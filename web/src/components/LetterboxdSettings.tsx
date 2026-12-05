import { useState } from "react";
import {
    type DmSettings,
    type LetterboxdSyncResult,
    setLetterboxd,
} from "../api";

// Réglages → Letterboxd: the member's username and the sync switch. On,
// the bot pulls their public diary feed every 15 min (and when they open
// the site), turning new entries into presences or solos.
export const LetterboxdSettings = ({
    settings,
    onSaved,
}: {
    settings: DmSettings;
    onSaved: (s: DmSettings) => void;
}) => {
    const [username, setUsername] = useState(settings.letterboxdUsername ?? "");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [result, setResult] = useState<LetterboxdSyncResult | null>(null);

    const save = (sync: boolean) => {
        setBusy(true);
        setError(null);
        setResult(null);
        setLetterboxd(username.trim() || null, sync)
            .then((r) => {
                onSaved(r);
                setResult(r.result);
            })
            .catch((e: Error) => setError(e.message))
            .finally(() => setBusy(false));
    };

    const on = settings.letterboxdSync;
    return (
        <div className="setting setting--stack">
            <div>
                <h2 className="setting__title">Synchroniser mon Letterboxd</h2>
                <p className="setting__body">
                    Chaque flim que tu notes dans ton diary Letterboxd arrive
                    ici tout seul : présent·e à la séance si c'était une soirée
                    Ensemble, sinon dans tes solos. Ta note remplit ton avis si
                    tu n'en as pas déjà mis. Ton profil Letterboxd doit être
                    public.
                </p>
                <form
                    className="lb-form"
                    onSubmit={(e) => {
                        e.preventDefault();
                        save(true);
                    }}
                >
                    <span className="mono muted">letterboxd.com/</span>
                    <input
                        className="search"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="ton pseudo"
                        aria-label="Pseudo Letterboxd"
                        maxLength={30}
                        disabled={busy}
                    />
                    <button
                        type="submit"
                        className="action action--primary"
                        disabled={busy || !username.trim()}
                    >
                        {busy ? "…" : on ? "Enregistrer" : "Activer"}
                    </button>
                    {on && (
                        <button
                            type="button"
                            className="action"
                            disabled={busy}
                            onClick={() => save(false)}
                        >
                            Désactiver
                        </button>
                    )}
                </form>
                {on && !result && !error && (
                    <p className="mono accent" style={{ margin: "10px 0 0" }}>
                        Synchronisé avec letterboxd.com/
                        {settings.letterboxdUsername}
                    </p>
                )}
                {result && (
                    <p className="mono accent" style={{ margin: "10px 0 0" }}>
                        Premier passage : {result.presences} présence(s),{" "}
                        {result.solos} solo(s), {result.ratings} note(s)
                        ajoutée(s).
                    </p>
                )}
                {error && (
                    <p
                        className="share__error mono"
                        role="alert"
                        style={{ marginTop: 10 }}
                    >
                        {error}
                    </p>
                )}
            </div>
        </div>
    );
};
