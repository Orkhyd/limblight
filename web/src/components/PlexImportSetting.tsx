import { useState } from "react";
import {
    type DmSettings,
    getDmSettings,
    importPlexHistory,
    type PlexImportResult,
} from "../api";
import { formatDate, plural } from "../format";

// Réglages → the one-off import of what was watched on Plex before the
// automatic sync existed. The series page offers it until it has been done
// once; from then on it lives here, behind a confirmation, because running
// it again also puts back what was unticked on purpose and re-follows
// shows that were dropped from the list.
export const PlexImportSetting = ({
    settings,
    onSaved,
}: {
    settings: DmSettings;
    onSaved: (settings: DmSettings) => void;
}) => {
    const [confirming, setConfirming] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [result, setResult] = useState<PlexImportResult | null>(null);
    const doneAt = settings.tvPlexImportedAt;

    const run = () => {
        setBusy(true);
        setError(null);
        importPlexHistory()
            .then((r) => {
                setResult(r);
                setConfirming(false);
                return getDmSettings().then(onSaved);
            })
            .catch((e: Error) => setError(e.message))
            .finally(() => setBusy(false));
    };

    return (
        <div className="setting setting--stack">
            <div>
                <h2 className="setting__title">Historique Plex → mes séries</h2>
                <p className="setting__body">
                    Coche d'un coup les épisodes que tu as déjà regardés sur
                    Plex (tes 3000 dernières lectures). La synchro automatique,
                    elle, ne prend que ce qui vient après son activation.
                    {doneAt && ` Importé le ${formatDate(doneAt)}.`}
                </p>
                {doneAt && (
                    <p className="mono warn-text">
                        Réimporter remet aussi les épisodes que tu as décochés
                        et les séries que tu as arrêté de suivre.
                    </p>
                )}
                <div className="lb-form">
                    {!doneAt || confirming ? (
                        <>
                            <button
                                type="button"
                                className="action action--primary"
                                disabled={busy}
                                onClick={run}
                            >
                                {busy
                                    ? "Import en cours…"
                                    : doneAt
                                      ? "Confirmer la réimportation"
                                      : "Importer mon historique"}
                            </button>
                            {confirming && (
                                <button
                                    type="button"
                                    className="action"
                                    disabled={busy}
                                    onClick={() => setConfirming(false)}
                                >
                                    Annuler
                                </button>
                            )}
                        </>
                    ) : (
                        <button
                            type="button"
                            className="action"
                            onClick={() => setConfirming(true)}
                        >
                            Réimporter
                        </button>
                    )}
                </div>
                {result && (
                    <p className="setting__body">
                        {plural(
                            result.episodes,
                            "épisode coché",
                            "épisodes cochés",
                        )}{" "}
                        sur {plural(result.shows, "série", "séries")}.
                        {!result.complete &&
                            " TMDB n'a pas répondu partout : relance l'import."}
                        {result.unmatched.length > 0 &&
                            ` Non reconnues par TMDB : ${result.unmatched.join(", ")}.`}
                    </p>
                )}
                {error && (
                    <p className="share__error mono" role="alert">
                        {error}
                    </p>
                )}
            </div>
        </div>
    );
};
