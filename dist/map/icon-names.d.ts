/** Mermaid に記載したアイコンの名前から Lucide のアイコンの名前を引く表（外部のアイコン集の名前は、頭を `ICON_SET_ALIASES` でまとめた `{頭}:{名前}`） */
export declare const MAP_ICON_NAMES: Readonly<Record<string, string>>;
/** 外部のアイコン集の名前の頭を、対応表の頭にまとめる表 */
export declare const ICON_SET_ALIASES: Readonly<Record<string, string>>;
/** 対応表に無い外部のアイコン集の名前と、Lucide に無い名前の代わりに描くアイコン */
export declare const MAP_DEFAULT_ICON = "box";
/** 分岐のノードの種類の行に描くアイコン */
export declare const MAP_DECISION_ICON = "split";
/** Mermaid に記載したアイコンの名前を、描く Lucide のアイコンの名前と、対応表で引けたかにする。`lucideNames` は点検だけが指定し、`:` を含まない名前が Lucide にあるかを確かめる */
export declare const lucideIconOf: ({ name, lucideNames, }: {
    name: string;
    lucideNames?: ReadonlySet<string> | undefined;
}) => {
    icon: string;
    known: boolean;
};
