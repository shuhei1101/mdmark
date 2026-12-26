/** 全ての線のラベルを、ノードとほかのラベルに重ねずに描ける図。1 つのノードから 3 つのノードへ出る線・グループの中と外をつなぐ線・往復する線・改行・2 文字のラベルを持つ */
export const labeledFlow = (direction: "LR" | "TB"): string =>
  [
    `flowchart ${direction}`,
    "  start[受付] -->|利用者が入力した内容を確認して検査へ渡す| check[検査]",
    "  start -->|検査を通らない入力の理由を返す| reject[差し戻し]",
    "  start -->|急ぎの依頼だけを先に知らせる| urgent[至急]",
    "  subgraph inner[内側]",
    "    store[(保存)] -->|合格| done[完了]",
    "    done -->|保存した結果を検査へ戻す| store",
    "  end",
    "  check -->|保存した記録を<br>通知の宛先へ送る| store",
    "  urgent -->|担当者の予定を確認して知らせる| done",
    "  done -->|通知| notice[通知先]",
    "",
  ].join("\n");

/** 全ての遷移のラベルを重ねずに描ける状態遷移図。同じ状態への遷移を 1 つ持つ */
export const LABELED_STATE = `stateDiagram-v2
  direction LR
  [*] --> 受付
  受付 --> 検査 : 利用者の入力を検査へ渡す
  検査 --> 検査 : 三回までもう一度試す
  検査 --> 完了 : 検査を通った入力を保存する
  検査 --> 差し戻し : 検査を通らない理由を返す
  差し戻し --> 受付 : 直した入力を受け付ける
  完了 --> [*]
`;

/** 全ての関係のラベルを重ねずに描ける C4 の図。要素 4 つと関係 5 本を持つ */
export const LABELED_C4 = `C4Context
  title 注文の受付の全体
  Person(customer, "顧客", "商品を注文する")
  System(shop, "注文の画面", "注文を受け付ける")
  System(stock, "在庫の管理", "在庫を数える")
  System_Ext(mail, "メールの配信", "利用者へ知らせる")
  Rel(customer, shop, "商品と数を選んで注文する")
  Rel(shop, stock, "注文の数だけ在庫を減らす")
  Rel(stock, shop, "残りの在庫の数を返却する")
  Rel(shop, mail, "注文の控えの送信を依頼する")
  Rel(mail, customer, "注文の控えをメールで送る")
`;

/** 全ての関連のラベルを、多重度の文字も避けて描ける ER 図 */
export const LABELED_ER = `erDiagram
  direction LR
  顧客 ||--o{ 注文 : "一人の顧客が何度も注文を行う"
  注文 ||--|{ 明細 : "注文は一つ以上の明細の行を必ず持つ"
  商品 ||--o{ 明細 : "明細の行が商品を参照する"
  注文 ||--o| 支払い : "注文の支払いは一度だけ行う"
`;

/** 16px の間隔で固定した 2 つのノードの間に、置き場所が無いラベルの線を持つ図と、その座標と説明の補足 */
export const UNPLACED_FLOW = {
  mermaid: `flowchart LR
  p[読み取る部分] -->|読み取った記法の結果を配置の計算へ渡す処理| q[配置する部分]
`,
  data: '{"version": 1, "notes": {"p->q": {"text": "ノードと線の並びを渡す"}}, "layout": {"p": {"pos": {"x": 0, "y": 0}}, "q": {"pos": {"x": 136, "y": 0}}}}',
};

/** 16px の間隔で固定した 2 つのテーブルの間に、置き場所が無いラベルの関連を持つ図と、その座標の補足 */
export const UNPLACED_ER = {
  mermaid: `erDiagram
  direction LR
  顧客 ||--o{ 注文 : "一人の顧客が期間を決めず何度も注文を行う"
`,
  data: '{"version": 1, "layout": {"顧客": {"pos": {"x": 0, "y": 0}}, "注文": {"pos": {"x": 256, "y": 0}}}}',
};

/** 16px の間隔で固定した 2 つの要素の間に、置き場所が無いラベルの関係と、線の中ほどに重なるラベルの関係を持つ C4 の動的図と、その座標の補足 */
export const UNPLACED_C4 = {
  mermaid: `C4Dynamic
  title 注文の流れ
  Container(web, "注文の画面", "React")
  Container(api, "注文の API", "Node.js")
  Container(log, "操作の記録", "Loki")
  Rel(web, api, "入力した注文の内容を検査して受付へ送る")
  Rel(web, log, "操作の履歴を残す")
`,
  data: '{"version": 1, "layout": {"web": {"pos": {"x": 0, "y": 0}}, "api": {"pos": {"x": 236, "y": 0}}, "log": {"pos": {"x": 40, "y": 90}}}}',
};
