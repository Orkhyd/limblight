// What #/encodages and its editor receive (src/web/editReviews.ts). Types
// only, so the site can import them.

import type { EditFill, EditFit, EditSegment } from "../editReview";
import type { MuxState } from "../frenchMux";

export interface AudioJobView {
    readonly tmdbId: number;
    readonly title: string;
    readonly release: string;
    readonly state: MuxState;
    readonly note: string | null;
    readonly updatedAt: string;
    readonly progress: number | null;
    // another edit, with an editor to open
    readonly edit: boolean;
}

export interface EditJobView {
    readonly tmdbId: number;
    readonly title: string;
    readonly release: string;
    readonly state: MuxState;
    readonly note: string | null;
    readonly updatedAt: string;
    readonly fits: ReadonlyArray<EditFit>;
    readonly speed: number;
    readonly refDuration: number;
    readonly candDuration: number;
    readonly fps: number;
    readonly proposed: ReadonlyArray<EditSegment>;
    readonly plan: ReadonlyArray<EditSegment> | null;
    readonly fill: EditFill;
    readonly previews: { readonly ref: string; readonly cand: string } | null;
}
