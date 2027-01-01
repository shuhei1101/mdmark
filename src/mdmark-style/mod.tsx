import { injectMarkerGuide } from "./marker-guide.ts";
import { renderReply } from "./reply.tsx";
import { renderUserMessage } from "./user-message.tsx";

/** Claude Code がフックの登録に指定する関数 */
type On = (event: string, ...rest: unknown[]) => void;

// `claude plugin validate` は、まとめた後のファイルで `$` の渡り先をたどる。このため mod の中では次のとおりにする
// - `$` を受け取る関数は `function` 宣言にする。esbuild は最上位の `const` を `var` にし、`var` の関数は渡り先と認められない
// - `$` は先頭の引数で指定し、オブジェクトに入れない
// - `$` の機能をほかの関数へ指定する場合は、`$.ui.copy(args)` のように `$` を記載したアロー関数で包む
/** `ui.render` の `AssistantMessage`・`UserMessage` と `classic.SessionStart` に、各ファイルのフックを登録する。`claude plugin validate` は、ファイルの最上位で宣言した関数の `register` だけを読む */
export function register(on: On): void {
  on("ui.render", { component: "AssistantMessage" }, renderReply);
  on("ui.render", { component: "UserMessage" }, renderUserMessage);
  on("classic.SessionStart", injectMarkerGuide);
}
