import { useEffect, useState } from "react";
import { type ApiMoment, sessionMoments } from "../api";
import { clock } from "../format";
import { Avatar } from "./ui";

// A séance's moments: the marks people made in its limb-rum room ("B"
// in the room), in film order. "Couper ce moment" opens c-limb's editor
// at that frame -- the server only sends that link to admins, since the
// editor is behind Pangolin. Nothing at all when the séance has none
// (every séance that wasn't watched in a room).
export const Moments = ({ sessionId }: { sessionId: string }) => {
    const [moments, setMoments] = useState<ReadonlyArray<ApiMoment>>([]);
    useEffect(() => {
        let alive = true;
        sessionMoments(sessionId)
            .then((m) => alive && setMoments(m))
            .catch(() => {
                // no moments shown is the same as none
            });
        return () => {
            alive = false;
        };
    }, [sessionId]);
    if (moments.length === 0) return null;
    return (
        <>
            <div className="mono muted moments__label">
                Moments · {moments.length}
            </div>
            <ol className="moments">
                {moments.map((m) => (
                    <li key={m.id} className="moments__item">
                        <span className="mono moments__time">
                            {clock(m.positionSeconds)}
                        </span>
                        <Avatar person={m.person} />
                        <span className="moments__who">{m.person.name}</span>
                        {m.editUrl && (
                            <a
                                className="mono moments__cut"
                                href={m.editUrl}
                                target="_blank"
                                rel="noreferrer"
                            >
                                Couper ce moment ↗
                            </a>
                        )}
                    </li>
                ))}
            </ol>
        </>
    );
};
