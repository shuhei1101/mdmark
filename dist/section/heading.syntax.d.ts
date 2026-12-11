import type { StateCore } from "markdown-it";
/** GitHub と同じ規則で文字を ID の元にする。作れないときは空文字 */
export declare const slugBase: (text: string) => string;
/** 見出しの文字から GitHub と同じ規則で ID を作り、使用済みの ID には `-1`・`-2` を付ける */
export declare const slugify: ({ text, used, }: {
    text: string;
    used: Map<string, number>;
}) => string;
/** 見出しの文字の末尾の `{#名前}` を分け、名前を除いた文字と名前を返却する。名前にならないときは `name` を持たず、文字はそのまま */
export declare const splitHeadingName: (text: string) => {
    text: string;
    name?: string;
};
/** 脚注の定義の外の全ての見出しに ID（`{#名前}` を記載した見出しは名前）を付け、`anchors` がオンなら見出しの文字の後にアンカーを追加し、見出しを `env.headings` に記録する */
export declare const assignHeadingIds: (state: StateCore) => void;
