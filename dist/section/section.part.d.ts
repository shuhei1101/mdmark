/** セクション（見出しとその中身）の HTML を返却する。`toggle` が `false` のときは開閉のボタンを配置せず中身を隠さない。`headingIds` が `false` のときは見出しの ID とアンカーを出さず、中身に開閉の記録の鍵を出す */
export declare const renderSection: ({ level, id, title, open, toggle, anchor, headingIds, bodyId, body, }: {
    /** 見出しの階層 */
    level: 1 | 2 | 3 | 4;
    /** 見出しの ID。中身の `id` を `section-{id}` にする */
    id: string;
    /** 見出しの中身の HTML */
    title: string;
    /** 中身が開いているか（既定 `true`） */
    open?: boolean | undefined;
    /** 開閉のボタンを付けるか（既定 `true`） */
    toggle?: boolean | undefined;
    /** 見出しに ID へのアンカーを付けるか（既定 `true`） */
    anchor?: boolean;
    /** 見出しの ID を出すか（既定 `true`） */
    headingIds?: boolean | undefined;
    /** 中身の `id`（省くと `section-{id}`。`headingIds` が `false` のときは無し） */
    bodyId?: string | undefined;
    /** 中身の HTML（`SLOT_MARKER` を指定できる） */
    body: string;
}) => string;
