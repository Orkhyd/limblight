import { useEffect, useState } from "react";
import {
    type ApiArchive,
    type ApiReaction,
    AVIS_EMOJIS,
    addReply,
    deleteReply,
    editReply,
    setEmoji,
} from "../api";
import { formatDate } from "../format";
import { Emoji } from "./Emoji";
import { MentionTextarea } from "./MentionTextarea";
import { RichText } from "./RichText";
import { Avatar } from "./ui";

// Same ids as src/web/social.ts's avisTarget / replyTarget.
const avisTarget = (sessionId: string, authorId: string) =>
    `avis:${sessionId}:${authorId}`;
const replyTarget = (replyId: string) => `reply:${replyId}`;

// The reactions under an avis or a reply: a count each, yours
// highlighted, who reacted on hover. On the viewer's own avis or reply
// (`own`) nobody reacts to themselves: only what others put, unclickable.
// Click toggles yours -- shown at
// once, before the server answers (and put back if it refuses); the
// archive reload that follows then carries the same state.
const EmojiBar = ({
    archive,
    target,
    on,
    viewerId,
    own,
    onChanged,
}: {
    archive: ApiArchive;
    target: string;
    on: Parameters<typeof setEmoji>[0];
    viewerId: string | null;
    own: boolean;
    onChanged: () => void;
}) => {
    // Per emoji: what the viewer just asked for, until the archive says so.
    const [wanted, setWanted] = useState<Readonly<Record<string, boolean>>>({});
    const [inFlight, setInFlight] = useState<ReadonlySet<string>>(new Set());
    const here = archive.emojis.filter((e) => e.target === target);
    const serverMine = (emoji: string) =>
        viewerId !== null &&
        here.some((e) => e.emoji === emoji && e.personId === viewerId);
    // A fresh archive is the truth again: drop what it has caught up with.
    // biome-ignore lint/correctness/useExhaustiveDependencies: re-run per archive, not per render
    useEffect(() => {
        setWanted((w) =>
            Object.fromEntries(
                Object.entries(w).filter(([e, v]) => serverMine(e) !== v),
            ),
        );
    }, [archive]);

    return (
        <div className="emojis">
            {AVIS_EMOJIS.map((emoji) => {
                const who = here.filter((e) => e.emoji === emoji);
                const server = serverMine(emoji);
                const mine = wanted[emoji] ?? server;
                const count =
                    who.length + (mine === server ? 0 : mine ? 1 : -1);
                if ((viewerId === null || own) && who.length === 0) return null;
                return (
                    <button
                        type="button"
                        key={emoji}
                        className={mine ? "emoji is-mine" : "emoji"}
                        aria-pressed={mine}
                        disabled={
                            inFlight.has(emoji) || viewerId === null || own
                        }
                        title={
                            who.length > 0
                                ? who
                                      .map(
                                          (e) =>
                                              archive.people[e.personId]
                                                  ?.name ?? "?",
                                      )
                                      .join(", ")
                                : "Réagir"
                        }
                        onClick={() => {
                            const next = !mine;
                            setWanted((w) => ({ ...w, [emoji]: next }));
                            setInFlight((f) => new Set(f).add(emoji));
                            setEmoji(on, emoji, next)
                                .then(onChanged)
                                .catch(() =>
                                    // Refused: back to what the server has.
                                    setWanted((w) => {
                                        const { [emoji]: _, ...rest } = w;
                                        return rest;
                                    }),
                                )
                                .finally(() =>
                                    setInFlight((f) => {
                                        const rest = new Set(f);
                                        rest.delete(emoji);
                                        return rest;
                                    }),
                                );
                        }}
                    >
                        <Emoji name={emoji} />
                        {count > 0 && (
                            <span className="emoji__count">{count}</span>
                        )}
                    </button>
                );
            })}
        </div>
    );
};

// Under one avis on a film's page: its reactions, its replies (each with
// its own reactions, ✎ and × on yours), and "Répondre".
export const AvisThread = ({
    archive,
    avis,
    viewerId,
    onChanged,
}: {
    archive: ApiArchive;
    avis: ApiReaction;
    viewerId: string | null;
    onChanged: () => void;
}) => {
    const [writing, setWriting] = useState(false);
    const [draft, setDraft] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    // the reply being changed, and its new text
    const [editing, setEditing] = useState<{
        id: string;
        text: string;
    } | null>(null);
    const replies = archive.replies.filter(
        (r) =>
            r.sessionId === avis.sessionId && r.avisAuthorId === avis.personId,
    );

    const run = (p: Promise<unknown>, after?: () => void) => {
        setBusy(true);
        setError(null);
        p.then(() => {
            after?.();
            onChanged();
        })
            .catch((e: Error) => setError(e.message))
            .finally(() => setBusy(false));
    };

    return (
        <div className="thread" id={avisTarget(avis.sessionId, avis.personId)}>
            <div className="thread__bar">
                <EmojiBar
                    archive={archive}
                    target={avisTarget(avis.sessionId, avis.personId)}
                    on={{
                        sessionId: avis.sessionId,
                        avisAuthorId: avis.personId,
                    }}
                    viewerId={viewerId}
                    own={avis.personId === viewerId}
                    onChanged={onChanged}
                />
                {viewerId !== null && !writing && (
                    <button
                        type="button"
                        className="thread__reply-btn mono"
                        onClick={() => setWriting(true)}
                    >
                        Répondre
                    </button>
                )}
            </div>
            {replies.length > 0 && (
                <ol className="replies">
                    {replies.map((r) => (
                        <li key={r.id} className="reply" id={replyTarget(r.id)}>
                            <div className="reply__head mono muted">
                                <Avatar person={archive.people[r.authorId]} />
                                {archive.people[r.authorId]?.name ?? r.authorId}
                                <span> · {formatDate(r.createdAt)}</span>
                                {r.editedAt && (
                                    <span title={formatDate(r.editedAt)}>
                                        · modifié
                                    </span>
                                )}
                                {r.authorId === viewerId && (
                                    // Hidden while editing but still there:
                                    // the × beside it mustn't slide under a
                                    // second click (a double click on ✎
                                    // deleted the reply).
                                    <button
                                        type="button"
                                        className="reply__delete"
                                        aria-label="Modifier ma réponse"
                                        title="Modifier ma réponse"
                                        disabled={busy || editing?.id === r.id}
                                        style={
                                            editing?.id === r.id
                                                ? { visibility: "hidden" }
                                                : undefined
                                        }
                                        onClick={() =>
                                            setEditing({
                                                id: r.id,
                                                text: r.body,
                                            })
                                        }
                                    >
                                        ✎
                                    </button>
                                )}
                                {r.authorId === viewerId && (
                                    <button
                                        type="button"
                                        className="reply__delete"
                                        aria-label="Supprimer ma réponse"
                                        title="Supprimer ma réponse"
                                        disabled={busy || editing?.id === r.id}
                                        style={
                                            editing?.id === r.id
                                                ? { visibility: "hidden" }
                                                : undefined
                                        }
                                        onClick={() => run(deleteReply(r.id))}
                                    >
                                        ×
                                    </button>
                                )}
                            </div>
                            {editing?.id === r.id ? (
                                <form
                                    className="reply-form"
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        if (!editing.text.trim()) return;
                                        run(editReply(r.id, editing.text), () =>
                                            setEditing(null),
                                        );
                                    }}
                                >
                                    <MentionTextarea
                                        className="search"
                                        rows={2}
                                        maxLength={1000}
                                        attachments
                                        value={editing.text}
                                        aria-label="Ta réponse"
                                        autoFocus
                                        onValueChange={(text) =>
                                            setEditing({ id: r.id, text })
                                        }
                                        onKeyDown={(e) => {
                                            if (e.key === "Escape")
                                                setEditing(null);
                                        }}
                                    />
                                    <div className="share__buttons">
                                        <button
                                            type="submit"
                                            className="action action--primary"
                                            disabled={
                                                busy || !editing.text.trim()
                                            }
                                        >
                                            {busy ? "…" : "Enregistrer"}
                                        </button>
                                        <button
                                            type="button"
                                            className="action"
                                            disabled={busy}
                                            onClick={() => setEditing(null)}
                                        >
                                            Annuler
                                        </button>
                                    </div>
                                </form>
                            ) : (
                                <p className="reply__body">
                                    <RichText text={r.body} embeds />
                                </p>
                            )}
                            {editing?.id !== r.id && (
                                <EmojiBar
                                    archive={archive}
                                    target={replyTarget(r.id)}
                                    on={{ replyId: r.id }}
                                    viewerId={viewerId}
                                    own={r.authorId === viewerId}
                                    onChanged={onChanged}
                                />
                            )}
                        </li>
                    ))}
                </ol>
            )}
            {writing && (
                <form
                    className="reply-form"
                    onSubmit={(e) => {
                        e.preventDefault();
                        if (!draft.trim()) return;
                        run(
                            addReply(avis.sessionId, avis.personId, draft),
                            () => {
                                setDraft("");
                                setWriting(false);
                            },
                        );
                    }}
                >
                    <MentionTextarea
                        className="search"
                        rows={2}
                        maxLength={1000}
                        attachments
                        value={draft}
                        placeholder={`Répondre à ${archive.people[avis.personId]?.name ?? "ce commentaire"}…`}
                        aria-label="Ta réponse"
                        onValueChange={setDraft}
                        onKeyDown={(e) => {
                            if (e.key === "Escape") setWriting(false);
                        }}
                    />
                    <div className="share__buttons">
                        <button
                            type="submit"
                            className="action action--primary"
                            disabled={busy || !draft.trim()}
                        >
                            {busy ? "…" : "Envoyer"}
                        </button>
                        <button
                            type="button"
                            className="action"
                            disabled={busy}
                            onClick={() => setWriting(false)}
                        >
                            Annuler
                        </button>
                    </div>
                </form>
            )}
            {error && (
                <p className="share__error mono" role="alert">
                    {error}
                </p>
            )}
        </div>
    );
};
