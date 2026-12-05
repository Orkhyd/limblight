import { useEffect, useState } from "react";

// State that outlives its page: opening a session unmounts the list, and
// coming back must find the same tab, view and search. Kept for the tab's
// lifetime in sessionStorage (so a reload keeps it too); storage can be
// unavailable (private mode, blocked site data), in which case it simply
// behaves like useState.
export const useStickyState = <T>(key: string, initial: T) => {
    const storageKey = `limblight:${key}`;
    const [value, setValue] = useState<T>(() => {
        try {
            const saved = sessionStorage.getItem(storageKey);
            return saved === null ? initial : (JSON.parse(saved) as T);
        } catch {
            return initial;
        }
    });
    useEffect(() => {
        try {
            sessionStorage.setItem(storageKey, JSON.stringify(value));
        } catch {
            // not persisted; the in-memory state still works
        }
    }, [storageKey, value]);
    return [value, setValue] as const;
};
