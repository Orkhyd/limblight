import { useEffect, useState } from "react";
import { CHANGELOG } from "../changelog";
import { formatDate, plural } from "../format";
import { href } from "../router";

// Above the archive list: a NEW badge pointing at Réglages until it's
// been visited, and "Quoi de neuf" -- open on the first visit after an
// update, collapsed to one line once you've left the list and come back.
// Remembered per browser; storage can be unavailable (private mode), in
// which case it simply shows open each time.
const SEEN_KEY = "limblight:changelog-seen";
export const SETTINGS_VISITED_KEY = "limblight:settings-visited";

const read = (key: string) => {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
};
const write = (key: string, value: string) => {
    try {
        localStorage.setItem(key, value);
    } catch {
        // not remembered; harmless
    }
};

const latest = CHANGELOG[0];

export const WhatsNew = ({ signedIn }: { signedIn: boolean }) => {
    // Decided once per visit of the list: open if this update hasn't been
    // shown yet. Leaving the list marks it seen, so coming back collapses it.
    const [open, setOpen] = useState(
        () => latest !== undefined && read(SEEN_KEY) !== latest.id,
    );
    const [settingsVisited] = useState(
        () => read(SETTINGS_VISITED_KEY) === "1",
    );
    useEffect(
        () => () => {
            if (latest) write(SEEN_KEY, latest.id);
        },
        [],
    );
    if (!latest) return null;

    return (
        <div className="whatsnew">
            {signedIn && !settingsVisited && (
                <a className="whatsnew__new" href={href.settings}>
                    <span className="new-badge mono">NEW</span>
                    <span>
                        Demandes d'avis après les flims : choisis-les dans tes
                        réglages <span aria-hidden>→</span>
                    </span>
                </a>
            )}
            <div className="whatsnew__log">
                <button
                    type="button"
                    className="whatsnew__head mono"
                    aria-expanded={open}
                    onClick={() => setOpen((o) => !o)}
                >
                    <span className="accent">Quoi de neuf</span>
                    <span className="muted">
                        {" "}
                        · {formatDate(`${latest.date}T12:00:00Z`)} ·{" "}
                        {plural(latest.items.length, "nouveauté", "nouveautés")}
                    </span>
                    <span className="whatsnew__chevron" aria-hidden>
                        {open ? "▾" : "▸"}
                    </span>
                </button>
                {open && (
                    <ul className="whatsnew__items">
                        {latest.items.map((item) => (
                            <li key={item.text}>
                                {item.href ? (
                                    <a href={item.href}>{item.text}</a>
                                ) : (
                                    item.text
                                )}
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </div>
    );
};
