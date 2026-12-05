import { useEffect, useState } from "react";
import {
    type DmSettings,
    getDmSettings,
    setDmSetting,
    setRequestLanguage,
} from "../api";
import { LetterboxdExport } from "../components/LetterboxdExport";
import { LetterboxdSettings } from "../components/LetterboxdSettings";
import { PlexImportSetting } from "../components/PlexImportSetting";
import { Segmented } from "../components/ui";
import { SETTINGS_VISITED_KEY } from "../components/WhatsNew";
import { readThemeChoice, setThemeChoice, type ThemeChoice } from "../theme";

const THEMES: ReadonlyArray<readonly [ThemeChoice, string]> = [
    ["auto", "Auto"],
    ["nuit", "Nuit"],
    ["rose", "Rose"],
];

const LANGUES = [
    ["standard", "Standard"],
    ["french", "Français"],
] as const;

const ROWS = [
    {
        dm: "ensemble",
        key: "ensembleDm",
        title: "Après une soirée Ensemble",
        body: "Un message privé quand le flim de la soirée est fini : une note, un commentaire, ton personnage préféré, un tag.",
    },
    {
        dm: "solo",
        key: "soloDm",
        title: "Après chacun de mes flims solo",
        body: "Le même message après chaque flim que tu finis seul·e sur Plex.",
    },
] as const;

// The two feedback DMs, one click each, both off until turned on. The
// same switches as /settings on Discord.
export const Settings = () => {
    const [settings, setSettings] = useState<DmSettings | null>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [theme, setTheme] = useState(readThemeChoice);
    // Visiting Réglages retires the list page's blinking NEW.
    useEffect(() => {
        try {
            localStorage.setItem(SETTINGS_VISITED_KEY, "1");
        } catch {
            // not remembered; the NEW just keeps showing
        }
    }, []);
    useEffect(() => {
        getDmSettings()
            .then(setSettings)
            .catch((e: Error) => setError(e.message));
    }, []);

    const toggle = (dm: "ensemble" | "solo", enabled: boolean) => {
        setBusy(dm);
        setError(null);
        setDmSetting(dm, enabled)
            .then(setSettings)
            .catch((e: Error) => setError(e.message))
            .finally(() => setBusy(null));
    };

    const chooseLanguage = (langue: DmSettings["requestLanguage"]) => {
        setBusy("langue");
        setError(null);
        setRequestLanguage(langue)
            .then(({ requestLanguage }) =>
                setSettings((s) => s && { ...s, requestLanguage }),
            )
            .catch((e: Error) => setError(e.message))
            .finally(() => setBusy(null));
    };

    return (
        <main className="page">
            <section className="hero">
                <h1 className="hero__word">
                    Réglages
                    <span className="hero__count">[avis]</span>
                </h1>
                <p
                    className="hero__lede"
                    style={{ marginTop: 32, maxWidth: "30ch" }}
                >
                    Le bot peut te demander ton avis{" "}
                    <em>juste après le flim.</em>
                </p>
            </section>
            <div className="settings">
                <div className="setting">
                    <div>
                        <h2 className="setting__title">Thème</h2>
                        <p className="setting__body">
                            Nuit, la salle obscure, par défaut ; Rose Néon, en
                            clair. Auto suit le réglage de ton appareil. Retenu
                            sur cet appareil seulement.
                        </p>
                    </div>
                    <Segmented
                        label="Thème"
                        options={THEMES}
                        value={theme}
                        onChange={(t) => {
                            setTheme(t);
                            setThemeChoice(t);
                        }}
                    />
                </div>
            </div>
            {settings === null && !error && (
                <div className="loader" style={{ margin: "48px 0" }} />
            )}
            {settings && (
                <div className="settings">
                    <div className="setting">
                        <div>
                            <h2 className="setting__title">
                                Langue de mes demandes
                            </h2>
                            <p className="setting__body">
                                La langue choisie d'office quand tu demandes un
                                flim ou une série pour Plex, sur le site comme
                                avec /req. Tu peux toujours changer au cas par
                                cas sur Demandes.
                            </p>
                        </div>
                        <Segmented
                            label="Langue de mes demandes"
                            options={LANGUES}
                            value={settings.requestLanguage}
                            onChange={(l) => busy === null && chooseLanguage(l)}
                        />
                    </div>
                </div>
            )}
            {settings && (
                <div className="settings">
                    {ROWS.map((row) => {
                        const on = settings[row.key];
                        return (
                            <div className="setting" key={row.dm}>
                                <div>
                                    <h2 className="setting__title">
                                        {row.title}
                                    </h2>
                                    <p className="setting__body">{row.body}</p>
                                    {row.dm === "solo" &&
                                        !settings.plexLinked && (
                                            <p className="mono warn-text">
                                                Lie d'abord ton compte Plex sur
                                                Discord avec /settings, sinon le
                                                bot ne voit pas tes flims.
                                            </p>
                                        )}
                                </div>
                                <button
                                    type="button"
                                    role="switch"
                                    aria-checked={on}
                                    className={`switch${on ? " switch--on" : ""}`}
                                    disabled={busy !== null}
                                    onClick={() => toggle(row.dm, !on)}
                                >
                                    <span className="switch__label mono">
                                        {busy === row.dm
                                            ? "…"
                                            : on
                                              ? "Activé"
                                              : "Désactivé"}
                                    </span>
                                    <span
                                        className="switch__knob"
                                        aria-hidden
                                    />
                                </button>
                            </div>
                        );
                    })}
                </div>
            )}
            {settings && (
                <div className="settings">
                    <LetterboxdSettings
                        settings={settings}
                        onSaved={setSettings}
                    />
                    <LetterboxdExport />
                    {settings.plexLinked && (
                        <PlexImportSetting
                            settings={settings}
                            onSaved={setSettings}
                        />
                    )}
                </div>
            )}
            {error && (
                <p className="share__error mono" role="alert">
                    {error}
                </p>
            )}
        </main>
    );
};
