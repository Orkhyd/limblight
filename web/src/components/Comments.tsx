import type { ApiArchive, ApiReaction } from "../api";
import { formatDate } from "../format";
import { embedsOnly } from "../richText";
import { href } from "../router";
import { AvisThread } from "./AvisThread";
import { RichText } from "./RichText";
import { Avatar } from "./ui";

// Every comment on a film, each with its reactions and replies -- on a
// session's page (currentSessionId: the others get a "séance du" link)
// and on a film's page. Someone's public solo avis says "en solo",
// without a link: its session isn't shown to anyone else.
export const Comments = ({
    archive,
    comments,
    currentSessionId,
    viewerId,
    onChanged,
}: {
    archive: ApiArchive;
    comments: ReadonlyArray<ApiReaction>;
    currentSessionId: string | null;
    viewerId: string | null;
    onChanged: () => void;
}) => (
    <div className="quotes">
        {comments.length === 0 ? (
            <p className="muted mono">Aucun commentaire pour le moment.</p>
        ) : (
            comments.map((r) => {
                const session = archive.sessions.find(
                    (s) => s.id === r.sessionId,
                );
                return (
                    <blockquote
                        className="quote"
                        key={`${r.sessionId}-${r.personId}`}
                    >
                        <p
                            className={
                                embedsOnly(r.comment ?? "")
                                    ? "quote__embeds"
                                    : undefined
                            }
                        >
                            <RichText text={r.comment ?? ""} embeds />
                        </p>
                        <footer className="mono muted">
                            <a
                                className="quote__who"
                                href={href.profile(r.personId)}
                            >
                                <Avatar person={archive.people[r.personId]} />
                                {archive.people[r.personId]?.name ?? r.personId}
                            </a>
                            {r.rating !== null && (
                                <span className="accent"> · {r.rating}/10</span>
                            )}
                            {session === undefined ? (
                                <span> · en solo</span>
                            ) : (
                                r.sessionId !== currentSessionId && (
                                    <a
                                        className="muted"
                                        href={href.session(r.sessionId)}
                                    >
                                        {" "}
                                        · {session.shared ? "séance" : "solo"}{" "}
                                        du {formatDate(session.watchedAt)}
                                    </a>
                                )
                            )}
                            {r.personId === viewerId &&
                                session !== undefined &&
                                r.sessionId !== currentSessionId && (
                                    <a
                                        className="muted quote__edit"
                                        href={href.session(r.sessionId)}
                                        title="Modifier mon avis, sur la page de la séance"
                                    >
                                        {" "}
                                        · ✎ modifier
                                    </a>
                                )}
                        </footer>
                        <AvisThread
                            archive={archive}
                            avis={r}
                            viewerId={viewerId}
                            onChanged={onChanged}
                        />
                    </blockquote>
                );
            })
        )}
    </div>
);
