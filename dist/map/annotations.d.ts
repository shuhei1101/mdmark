/** 図のツールチップに出す注記 1 つ */
export type MapAnnotation = {
    number: number;
    html: string;
};
/** 範囲の `data-map-annotations` と補足の `notes` から、要素の ID ごとの注記（番号の順）を返却する。本文は描いた注記の一覧の項目から取得する */
export declare const readMapAnnotations: ({ range, notes, }: {
    range: HTMLElement;
    notes: Record<string, {
        text?: string | undefined;
        annotations?: string[] | undefined;
    }>;
}) => Record<string, MapAnnotation[]>;
/** 範囲の中の持ち主の `id` を、注記の一覧の戻るリンクの行き先に合わせる */
export declare const linkAnnotationOwners: (range: HTMLElement) => void;
