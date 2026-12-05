import type { ApiArchive } from "../api";
import { RichEmbeds, RichText } from "../components/RichText";
import { Avatar } from "../components/ui";
import { linkForSession, titleForSession } from "../derive";
import { formatDate } from "../format";
import { textWithoutEmbeds } from "../richText";

const FEED_MAX = 80;

// "Fil": the server's latest comments and replies, newest first -- from
// the archive the viewer may see: a solo watch never shows up here, only
// an avis its author made public (which then links to the film's page).
export const Feed = ({ archive }: { archive: ApiArchive }) => {
    const titleOf = (sessionId: string) => titleForSession(archive, sessionId);
    const name = (id: string) => archive.people[id]?.name ?? "?";
    const items = [
        ...archive.reactions
            .filter((r) => r.comment)
            .map((r) => ({
                key: `avis-${r.sessionId}-${r.personId}`,
                at: r.reactedAt,
                by: r.personId,
                sessionId: r.sessionId,
                what: `a commenté ${titleOf(r.sessionId)}`,
                body: r.comment ?? "",
                rating: r.rating,
            })),
        ...archive.replies.map((r) => ({
            key: `reply-${r.id}`,
            at: r.createdAt,
            by: r.authorId,
            sessionId: r.sessionId,
            what: `a répondu à ${r.avisAuthorId === r.authorId ? "son commentaire" : name(r.avisAuthorId)} sur ${titleOf(r.sessionId)}`,
            body: r.body,
            rating: null,
        })),
    ]
        .sort((a, b) => b.at.localeCompare(a.at))
        .slice(0, FEED_MAX);

    return (
        <main className="page">
            <section className="hero">
                <h1 className="hero__word">Fil</h1>
                <p className="mono muted">
                    Les derniers commentaires et réponses du serveur.
                </p>
            </section>
            <ol className="feed">
                {items.length === 0 && (
                    <p className="mono muted">Rien pour l'instant.</p>
                )}
                {items.map((i) => (
                    <li key={i.key} className="feed__item">
                        <a href={linkForSession(archive, i.sessionId)}>
                            <div className="feed__head mono muted">
                                <Avatar person={archive.people[i.by]} />
                                <span>
                                    <strong className="feed__who">
                                        {name(i.by)}
                                    </strong>{" "}
                                    {i.what}
                                    {i.rating !== null && (
                                        <span className="accent">
                                            {" "}
                                            · {i.rating}/10
                                        </span>
                                    )}
                                </span>
                                <span className="feed__date">
                                    {formatDate(i.at)}
                                </span>
                            </div>
                            {textWithoutEmbeds(i.body) !== "" && (
                                <p className="feed__body">
                                    <RichText
                                        text={i.body}
                                        inLink
                                        withoutEmbeds
                                    />
                                </p>
                            )}
                        </a>
                        <RichEmbeds text={i.body} />
                    </li>
                ))}
            </ol>
        </main>
    );
};
