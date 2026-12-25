/** map の単体テストの見本（モック `docs/mock/refs/445/assets/samples.js` と同じ Mermaid。補足は ER 図『mapの補足』の構造の JSON） */

/** 構成図: 入れ子 2 レイヤーのグループ・グループをまたぐ線・種類のクラス（ノード 10・グループ 4・線 12） */
export const FLOW = `flowchart LR
  user(["利用側のページ"]):::outside
  subgraph lib [mdmark]
    direction LR
    mount["mount"]:::step
    subgraph read [記法の読み取り]
      direction TB
      marker["map のマーカーの読み取り"]:::step
      mermaid["Mermaid の記法の読み取り"]:::step
      data["補足の検査"]:::step
    end
    subgraph place [配置]
      direction TB
      layout["入れ子のグループの自動配置"]:::step
      route["線の経路"]:::step
    end
    frame["図の枠"]:::step
  end
  subgraph store [データ]
    direction TB
    index[("索引")]:::store
    doc[("文書の Markdown")]:::store
  end
  user -->|設定と Markdown| mount
  mount --> marker
  doc -.-> marker
  marker -->|mermaid のブロック| mermaid
  marker -->|補足| data
  index -.-> data
  mermaid -->|ノードと線| layout
  data -->|layout の上書き| layout
  layout --> route
  route <--> frame
  data --> frame
  frame -->|HTML| user
`;

/** シーケンス図（参加者 5・メッセージ 7・ブロック 3・注記 1・活性化 1） */
export const SEQUENCE = `sequenceDiagram
  autonumber
  participant user as 利用側のページ
  participant mount as mount
  participant marker as map のマーカーの読み取り
  participant mermaid as Mermaid の記法の読み取り
  participant layout as 自動配置
  %% block: 描く前の準備
  rect rgb(240, 244, 255)
    user->>+mount: 設定と Markdown
  end
  loop map の範囲ごと
    mount->>marker: map の範囲
    alt mermaid のブロックがある
      marker->>mermaid: mermaid のブロック
      mermaid->>layout: ノードと線
      layout-->>mount: 配置した図
    else ブロックが無い
      marker--xmount: 書き方の警告
    end
  end
  Note over user,mount: 全ての範囲を描き終えてから返す
  mount-->>-user: 描いた文書
`;

/** 構成図の補足（JSON のオブジェクト。複数の行にわたる） */
export const DATA = `{
  "version": 1,
  "notes": {
    "layout": {"text": "内側のグループから配置し、グループの大きさを決めてから外側を配置する"},
    "data": {"text": "version と機能ごとのキーをスキーマで検査する"}
  },
  "walkthroughs": [
    {"title": "mount に渡す", "text": "利用側のページが、設定と Markdown を mount に渡します。", "nodes": ["user", "mount"]},
    {
      "title": "文書と索引を読む",
      "text": "文書と索引は、補足の検査と map のマーカーの読み取りに読まれます。\\n索引の用語と別名は、補足の検査でラベルと notes の文の照合に使います。\\n文書の Markdown は、map の範囲ごとに 1 つの図の定義に分けます。",
      "nodes": ["doc", "index", "data"]
    },
    {"title": "線の経路を決める", "text": "配置のグループの中で、自動配置の後に線の経路を決めます。", "enter": "place", "nodes": ["layout", "route"]},
    {"title": "大きさを伝え合う", "text": "線の経路と図の枠は、描き直すたびに互いに大きさを伝え合います。", "nodes": ["route", "frame"]}
  ],
  "layout": {
    "read": {"color": "blue"},
    "place": {"color": "green"},
    "store": {"color": "orange"}
  }
}
`;

/** 使う側の設定の map（既定を当てた後の形） */
export const CONFIG = {
  node_fit: "height" as const,
  url_state: true,
  kinds: {
    step: { label: "処理", icon: "cog", shape: "rounded" as const },
    store: {
      label: "保存先",
      icon: "database",
      shape: "rect" as const,
      color: "purple",
    },
    outside: {
      label: "外部",
      icon: "globe",
      shape: "pill" as const,
      color: "green",
    },
  },
  lines: {
    "-.->": { dash: "dashed" as const, head: "open" as const },
    "==>": { width: "thick" as const, color: "orange" },
    back: { dash: "dotted" as const, head: "open" as const },
  },
  packets: { fill: "tinted" as const, palette: "accent" as const },
};

/** map の範囲の Markdown を組み立てる */
export const mapRange = ({
  args,
  mermaid,
  data: dataOption,
}: {
  args?: string | undefined;
  mermaid?: string;
  data?: string | undefined;
}): string => {
  const open = args === undefined ? "<!-- map -->" : `<!-- map: ${args} -->`;
  const block =
    mermaid === undefined ? "" : `\n\n\`\`\`mermaid\n${mermaid}\`\`\`\n`;
  const data =
    dataOption === undefined ? "" : `\n<!-- map-data: ${dataOption} -->\n`;
  return `${open}${block}${data}\n<!-- /map -->\n`;
};

/** ER 図（テーブル 5・関連 5。モック `docs/mock/refs/531/assets/samples.js` の `ER` と同じ） */
export const ER = `erDiagram
  顧客 {
    int id PK
    string 名前
    string メール UK "ログインに使う"
  }
  注文 {
    int id PK
    int 顧客ID FK
    date 注文日
    string 状態
    int 合計
    string 配送先
    string 備考 "利用者が入力した自由な文"
    datetime 更新日時
  }
  明細 {
    int id PK
    int 注文ID FK
    int 商品ID FK
    int 数量
  }
  商品 {
    int id PK
    string 名前
    int 価格
  }
  支払い {
    int id PK
    int 注文ID FK
    int 金額
  }
  顧客 ||--o{ 注文 : "注文する"
  注文 ||--|{ 明細 : "含む"
  明細 }o--|| 商品 : "指す"
  注文 ||..o{ 支払い : "支払う"
  商品 |o--|| 顧客 : "最後に見た"
`;

/** ER 図の補足（説明・分類） */
export const ER_DATA = `{
  "version": 1,
  "notes": {
    "注文": {"text": "1 回の注文。明細と支払いを持つ"},
    "注文.状態": {"text": "下書き・確定・発送済み・取り消し"},
    "r2": {"text": "注文 1 件に明細が 1 件以上つながる"}
  },
  "groups": {"記録": {"title": "記録", "tables": ["注文", "明細", "支払い"]}}
}
`;

/** 状態遷移図（遷移 13・入れ子の状態 2・注記 1・分岐 1。モックの `STATE` と同じ） */
export const STATE = `stateDiagram-v2
  direction LR
  state "差し戻しの理由を確認する" as s1
  state 判定 <<choice>>
  [*] --> 下書き
  下書き --> 下書き : 保存する
  下書き --> 確認待ち : 提出する
  確認待ち --> 判定 : 確認する
  判定 --> 実行中 : 承認
  判定 --> s1 : 差し戻し
  s1 --> 処理 : 再開する
  実行中 --> 完了 : 終える
  state 実行中 {
    direction LR
    準備
    処理
    [*] --> 準備
    処理 --> [*]
  }
  完了 --> [*]
  state 保留 {
    待機
  }
  確認待ち --> 保留 : 保留する
  保留 --> 確認待ち : 戻す
  note right of 確認待ち : 担当者が内容を確認する
`;

/** 状態遷移図の補足（説明） */
export const STATE_DATA = `{
  "version": 1,
  "notes": {
    "確認待ち": {"text": "担当者の確認を待つ状態"},
    "t6": {"text": "差し戻しの理由はコメントに残る"}
  }
}
`;

/** クラス図（クラス 6・関係 7・namespace 1・ノート 1。モック `docs/mock/refs/596/assets/samples.js` の `CLASS` と同じ） */
export const CLASS = `classDiagram
  namespace 形状 {
    class 図形 {
      <<interface>>
      +面積() float
    }
    class 基本図形 {
      #色 string
      +描く()*
      +数$ int
    }
    class 円 {
      -半径 float
      +面積() float
    }
  }
  class 図面 {
    +名前 string
    +追加(図形 g) void
  }
  class 一覧~T~ {
    -要素 T[]
    +先頭() T
  }
  class 描画器 {
    ~拡大率 float
    +描画(図面 d) void
  }
  基本図形 ..|> 図形
  基本図形 <|-- 円
  図面 *-- 基本図形
  図面 o-- 一覧
  描画器 --> 図面 : 描く
  描画器 ..> 図形
  一覧 "1" -- "*" 円
  note for 描画器 "画面ごとに 1 つ作る"
`;

/** クラス図の補足（説明・色・座標） */
export const CLASS_DATA = `{
  "version": 1,
  "notes": {
    "基本図形": {"text": "色を持つ図形の共通の親"},
    "基本図形.描く": {"text": "子のクラスで描き方を決める"},
    "r5": {"text": "描画器は図面を 1 つずつ描く"}
  },
  "layout": {"一覧": {"color": "green"}, "描画器": {"pos": {"x": 0, "y": 0}}}
}
`;

/** 長いメンバー・型の引数・長いラベル・namespace・ノートを持つクラス図（インターフェース定義の正常系（map のクラス図で長いメンバーとラベルを重ねずに描く）と同じ） */
export const LONG_CLASS = `classDiagram
  namespace 変換 {
    class 応答変換
    class 時間範囲 {
      +時間範囲(期間) tuple~int, int~
    }
  }
  class 検索 {
    +検索(絞り込み条件, 期間, 件数, 詳細度, 件数のみ) dict
  }
  class 設定 {
    +エージェント: str | None
    +対応: dict~str, list~int~~
  }
  検索 ..> 応答変換 : 応答の変換
  検索 ..> 時間範囲 : 期間の解決
  検索 ..> 設定 : ASGI アプリの生成
  note for 検索 "絞り込みと期間から結果を返す"
`;

/** LONG_CLASS の補足（「設定」の幅 320） */
export const LONG_CLASS_DATA = `{"version": 1, "layout": {"設定": {"width": 320}}}`;

/** アーキテクチャ図（group 2・service 6・junction 1・線 6。モックの `ARCH` と同じ） */
export const ARCH = `architecture-beta
  group cloud(cloud)[クラウド]
  group app(server)[アプリ] in cloud
  service web(internet)[利用者のブラウザ]
  service api(server)[API サーバー] in app
  service worker(server)[ジョブ] in app
  service db(database)[データベース] in cloud
  service files(disk)[ファイル置き場] in cloud
  service cdn(cloud)[配信網]
  junction hub in cloud
  web:R --> L:cdn
  cdn:R --> L:api
  api:B -- T:worker
  api{group}:R -- L:hub
  hub:R -- L:db
  hub:B -- T:files
`;

/** アーキテクチャ図の補足（説明・座標・入る辺） */
export const ARCH_DATA = `{
  "version": 1,
  "notes": {
    "api": {"text": "利用者の要求を受ける"},
    "r3": {"text": "時間の掛かる処理をジョブへ渡す"}
  },
  "layout": {"web": {"pos": {"x": 0, "y": 120}}, "r2": {"ends": {"to": {"side": "top"}}}}
}
`;

/** C4 図（要素 7・境界 2・関係 6。モックの `C4` と同じ） */
export const C4 = `C4Context
  title 注文のシステムの全体
  Person(customer, "顧客", "商品を注文する人")
  Person_Ext(support, "サポートの担当", "問い合わせに答える")
  Enterprise_Boundary(company, "自社") {
    System_Boundary(shop, "通販") {
      System(store, "注文のシステム", "注文と支払いを受け付ける")
      System(stock, "在庫のシステム", "在庫の数を持つ")
      SystemDb(orders, "注文のデータベース", "注文と明細を保存する")
    }
    SystemQueue(events, "通知の待ち行列", "発送の通知を順に送る")
  }
  System_Ext(pay, "決済代行", "カードの決済")
  Rel(customer, store, "注文する", "HTTPS")
  Rel_D(store, orders, "保存する")
  Rel_R(store, stock, "在庫を引き当てる")
  BiRel(store, pay, "決済する")
  Rel(store, events, "通知を積む")
  Rel(support, store, "注文を調べる")
`;

/** C4 図の補足（説明・座標） */
export const C4_DATA = `{
  "version": 1,
  "notes": {"store": {"text": "注文の受付から通知までを持つ"}},
  "layout": {"orders": {"pos": {"x": 0, "y": 200}}}
}
`;

/** C4 のコンテナ図（モック `docs/mock/refs/660/assets/samples.js` の `CONTAINER` と同じ） */
export const C4_CONTAINER = `C4Container
  title 注文のシステムのコンテナ
  Person(customer, "顧客", "商品を注文する人")
  System_Ext(pay, "決済代行", "カードの決済")
  Container_Boundary(shop, "注文のシステム") {
    Container(web, "注文の画面", "React", "商品を選んで注文する")
    Container(api, "注文の API", "Node.js", "注文と支払いを受け付ける")
    ContainerDb(db, "注文のデータベース", "PostgreSQL", "注文と明細を保存する")
    ContainerQueue(queue, "通知の待ち行列", "SQS", "発送の通知を順に送る")
  }
  Container_Ext(mail, "メールの配信", "SendGrid", "通知のメールを送る")
  Rel(customer, web, "注文する", "HTTPS")
  Rel(web, api, "注文を送る", "JSON/HTTPS")
  Rel_D(api, db, "保存する", "SQL")
  Rel(api, queue, "通知を積む")
  BiRel(api, pay, "決済する")
  Rel(queue, mail, "送信を頼む")
`;

/** C4 のコンテナ図の補足 */
export const C4_CONTAINER_DATA = `{"version": 1, "notes": {"api": {"text": "注文の受付から通知までを持つ"}}, "layout": {}}`;

/** C4 のコンポーネント図（モックの `COMPONENT` と同じ） */
export const C4_COMPONENT = `C4Component
  title 注文の API のコンポーネント
  Container_Boundary(api, "注文の API") {
    Component(router, "受付", "Express", "要求を振り分ける")
    Component(order, "注文の処理", "TypeScript", "在庫と支払いを確かめる")
    ComponentDb(repo, "注文の保存", "Prisma", "注文を読み書きする")
    ComponentQueue(notify, "通知の送信", "SQS SDK", "通知を待ち行列へ積む")
  }
  Component_Ext(pay, "決済の SDK", "Stripe", "決済代行を呼ぶ")
  Rel(router, order, "注文を渡す")
  Rel(order, repo, "保存する")
  Rel(order, notify, "通知を積む")
  Rel(order, pay, "決済する", "HTTPS")
`;

/** C4 の動的図（モックの `DYNAMIC` と同じ。`RelIndex` を記載の 3 番目に持つ） */
export const C4_DYNAMIC = `C4Dynamic
  title 注文の流れ
  Person(customer, "顧客")
  Container(web, "注文の画面", "React")
  Container(api, "注文の API", "Node.js")
  ContainerDb(db, "注文のデータベース", "PostgreSQL")
  Rel(customer, web, "注文を入力する")
  Rel(web, api, "注文を送る", "JSON/HTTPS")
  RelIndex(5, api, db, "注文を保存する", "SQL")
  Rel(api, web, "受付の番号を返す")
`;

/** 関係を再生する C4 の動的図（#677 のモックの `DYNAMIC` と同じ） */
export const C4_DYNAMIC_PLAY = `C4Dynamic
  title 注文の流れ
  Person(customer, "顧客")
  Container(web, "注文の画面", "React")
  Container(api, "注文の API", "Node.js")
  Container_Boundary(store, "注文の保存") {
    ContainerDb(db, "注文のデータベース", "PostgreSQL")
  }
  Rel(customer, web, "注文を入力する")
  Rel(web, api, "注文を送る", "JSON/HTTPS")
  RelIndex(7, api, web, "受付の番号を返す")
  Rel(api, db, "注文を保存する", "SQL")
  BiRel(web, customer, "結果を確かめる")
`;

/** 関係を再生する C4 の動的図の補足（#677 のモックの `DYNAMIC_DATA` の `notes` のキーを `r2` にしたもの） */
export const C4_DYNAMIC_PLAY_DATA = `{"version": 1, "notes": {"r2": {"text": "画面の入力を JSON にして API へ送る"}}, "layout": {"store": {"collapsed": true}}}`;

/** 関係を再生する C4 の動的図に、手順 2 つの案内を加えた補足（#677 のモックの `DYNAMIC_WALK_DATA`） */
export const C4_DYNAMIC_WALK_DATA = `{"version": 1, "notes": {}, "layout": {}, "walkthroughs": [{"title": "注文を受け付ける", "text": "顧客の入力を画面が受け、API へ送る", "nodes": ["customer", "web", "api"]}, {"title": "注文を保存する", "text": "API が注文をデータベースに保存する", "nodes": ["api", "db"]}]}`;

/** C4 の配置図（モックの `DEPLOYMENT` と同じ） */
export const C4_DEPLOYMENT = `C4Deployment
  title 注文のシステムの配置
  Deployment_Node(cloud, "クラウド", "AWS") {
    Deployment_Node(region, "東京のリージョン", "ap-northeast-1") {
      Node_L(app, "アプリのサーバー", "ECS Fargate") {
        Container(api, "注文の API", "Node.js", "注文と支払いを受け付ける")
      }
      Node_R(dbnode, "データベースのサーバー", "RDS") {
        ContainerDb(db, "注文のデータベース", "PostgreSQL", "注文と明細を保存する")
      }
    }
  }
  Deployment_Node(browser, "利用者の端末", "ブラウザ") {
    Container(web, "注文の画面", "React", "商品を選んで注文する")
  }
  Rel(web, api, "注文を送る", "HTTPS")
  Rel(api, db, "保存する", "SQL")
`;

/** C4 の配置図の補足 */
export const C4_DEPLOYMENT_DATA = `{"version": 1, "notes": {"api": {"text": "2 台で動かす"}}, "layout": {}}`;

/** 読めない行を持つ C4 のコンテナ図（モックの `UNREADABLE` と同じ） */
export const C4_UNREADABLE = `C4Container
  title 読めない行を持つコンテナ図
  Person(customer, "顧客")
  Container(web, "注文の画面", "React")
  Container(api "注文の API")
  Rel(customer, web, "注文する")
  Rel(web, api, "注文を送る")
`;

/** マインドマップ（根 1・1 レイヤー目の枝 4・項目 14。モック `docs/mock/refs/649/assets/samples.js` の `MINDMAP` と同じ） */
export const MINDMAP = `mindmap
  root((企画の論点))
    a1[目的]
      利用者を増やす
      継続して使ってもらう
    (体制)
      課題
        人手が足りない
      ))担当の割り当て((
    )予算(
      課題
        見積もりが粗い
    {{スケジュール}}
      リリースの時期を四半期の終わりまでに決めて関係者へ共有する
        ::icon(fa fa-book)
      マイルストーン
      :::urgent
`;

/** 見た目を指定する行（`::icon()` と `:::`）を持たないマインドマップ（モックの `MINDMAP_PLAIN` と同じ） */
export const MINDMAP_PLAIN = MINDMAP.split("\n")
  .filter(
    (line) =>
      !line.trim().startsWith("::icon(") && !line.trim().startsWith(":::"),
  )
  .join("\n");

/** マインドマップの補足（説明。モックの `MINDMAP_DATA` と同じ） */
export const MINDMAP_DATA = `{
  "version": 1,
  "notes": {
    "a1": {"text": "利用者の数と、続けて使う割合の 2 つで測る"},
    "人手が足りない": {"text": "開発 2 名・デザイン 0 名"}
  }
}
`;

/** マインドマップの補足の layout（色と閉じた状態、適用しない座標と並び順。モックの `MINDMAP_LAYOUT_DATA` と同じ） */
export const MINDMAP_LAYOUT_DATA = `{
  "version": 1,
  "notes": {
    "a1": {"text": "利用者の数と、続けて使う割合の 2 つで測る"},
    "人手が足りない": {"text": "開発 2 名・デザイン 0 名"}
  },
  "layout": {
    "a1": {"color": "purple"},
    "予算": {"collapsed": true},
    "マイルストーン": {"pos": {"x": 40, "y": 40}},
    "継続して使ってもらう": {"order": 0}
  }
}
`;

/** マインドマップの補足の案内（手順 2 は体制の中へ入る。モックの `MINDMAP_WALK_DATA` と同じ） */
export const MINDMAP_WALK_DATA = `{
  "version": 1,
  "notes": {
    "a1": {"text": "利用者の数と、続けて使う割合の 2 つで測る"},
    "人手が足りない": {"text": "開発 2 名・デザイン 0 名"}
  },
  "walkthroughs": [
    {"title": "目的と体制", "text": "まず、何のためにやるかと、誰がやるかを決める", "nodes": ["a1", "体制"]},
    {"title": "体制の課題", "text": "体制の中では、人手の不足がいちばん大きい課題", "enter": "体制", "nodes": ["人手が足りない"]}
  ]
}
`;

/** 2 つ目の根を持つマインドマップ（モックの `MINDMAP_UNREADABLE` と同じ） */
export const MINDMAP_UNREADABLE = `mindmap
  root((企画の論点))
    a1[目的]
      利用者を増やす
    (体制)
 二つ目の根
`;

/** ガントチャート（section 4・タスク 8。モック `docs/mock/refs/653/assets/samples.js` の `GANTT` と同じ） */
export const GANTT = `gantt
  title リリースの計画
  dateFormat YYYY-MM-DD
  axisFormat %m/%d
  excludes weekends
  section 準備
    要件を決める :done, req, 2026-11-02, 3d
    設計する :active, des, after req, 4d
  section 開発
    実装する :crit, imp, after des, 5d
    結合テスト :tst, after imp, 3d
  section 準備
    環境を用意する :env, 2026-11-09, 2026-11-13
    手順書を書く :2026-11-16, 2d
  section 公開
    リリース判定 :milestone, rel, after tst, 0d
    告知する :after rel, 2d
`;

/** ガントチャートの補足（モックの `GANTT_DATA` と同じ） */
export const GANTT_DATA = `{
  "version": 1,
  "notes": {
    "imp": {"text": "map の 5 種類の読み取りと配置を実装する"},
    "手順書を書く": {"text": "利用側の更新の手順を含める"}
  }
}
`;

/** ガントチャートの補足の layout（モックの `GANTT_LAYOUT_DATA` と同じ） */
export const GANTT_LAYOUT_DATA = `{
  "version": 1,
  "notes": {
    "imp": {"text": "map の 5 種類の読み取りと配置を実装する"},
    "手順書を書く": {"text": "利用側の更新の手順を含める"}
  },
  "layout": {
    "rel": {"color": "purple"},
    "公開": {"collapsed": true},
    "tst": {"pos": {"x": 40, "y": 40}}
  }
}
`;

/** タイムライン（section 2・期間 6・出来事 9。モックの `TIMELINE` と同じ） */
export const TIMELINE = `timeline
  title mdmark の歩み
  2026-04 : 構想を書く
  section 記法を作る
    2026-05 : 表のマーカー : 注意書き : タブ
    2026-06 : 図の部品
  section 図を広げる
    2026-08 : map を追加する : シーケンス図
    2026-10 : ER 図と状態遷移図
    2026-11 : マインドマップ
`;

/** タイムラインの補足（モックの `TIMELINE_DATA` と同じ） */
export const TIMELINE_DATA = `{
  "version": 1,
  "notes": {
    "2026-08": {"text": "Mermaid と補足で図を書けるようにした"},
    "マインドマップ": {"text": "木の配置を追加した"}
  }
}
`;

/** Git グラフ（ブランチ 3・commit 10。モックの `GIT_GRAPH` と同じ） */
export const GIT_GRAPH = `gitGraph
  commit id: "init"
  commit msg: "README を書く"
  branch develop
  checkout develop
  commit id: "map" tag: "v0.10.0"
  branch feat
  checkout feat
  commit msg: "gantt を足す"
  commit type: HIGHLIGHT id: "axis"
  checkout develop
  commit
  merge feat
  checkout main
  commit type: REVERSE msg: "誤りを戻す"
  cherry-pick id: "map"
  merge develop
`;

/** Git グラフの補足（モックの `GIT_GRAPH_DATA` と同じ） */
export const GIT_GRAPH_DATA = `{
  "version": 1,
  "notes": {
    "axis": {"text": "軸に沿った配置を入れた commit"},
    "README を書く": {"text": "最初の説明"},
    "c6": {"text": "develop の作業の続き"},
    "feat": {"text": "機能を足すブランチ"}
  }
}
`;

/** ジャーニー（section 3・タスク 7・人 3。モックの `JOURNEY` と同じ） */
export const JOURNEY = `journey
  title 文書を書いて読む
  section 書く
    記法を調べる: 2: 作成者
    図を書く: 4: 作成者, AI
  section 点検する
    mdmark check を流す: 3: 作成者, AI
    ずれを直す: 1: 作成者
  section 読む
    文書を開く: 5: 読者
    図を辿る: 4: 読者, 作成者, AI
    検索する: 3: 読者
`;

/** ジャーニーの補足（モックの `JOURNEY_DATA` と同じ） */
export const JOURNEY_DATA = `{
  "version": 1,
  "notes": {
    "ずれを直す": {"text": "直し方が分からない警告が残る"}
  }
}
`;

/** ブロック図（columns 3・入れ子 1・space 1・線 3。モックの `BLOCK` と同じ） */
export const BLOCK = `block-beta
  columns 3
  page["利用側のページ"]:2 cdn[("CDN")]
  mdmark(("mdmark"))
  space
  block:core
    columns 2
    parse["読み取り"] layout("配置")
  end
  doc["文書"] cache[("キャッシュ")]
  page --> mdmark
  mdmark -- "描く" --> core
  cdn --> page
`;

/** ブロック図の補足（モックの `BLOCK_DATA` と同じ） */
export const BLOCK_DATA = `{
  "version": 1,
  "notes": {
    "core": {"text": "種類ごとの読み取りと配置"}
  }
}
`;

/** ブロック図の補足の layout（モックの `BLOCK_LAYOUT_DATA` と同じ） */
export const BLOCK_LAYOUT_DATA = `{
  "version": 1,
  "notes": {
    "core": {"text": "種類ごとの読み取りと配置"}
  },
  "layout": {
    "mdmark": {"color": "green"},
    "core": {"collapsed": true},
    "doc": {"pos": {"x": 0, "y": 0}}
  }
}
`;

/** 読めない行を持つガントチャート（モックの `GANTT_UNREADABLE` と同じ） */
export const GANTT_UNREADABLE = `gantt
  dateFormat YYYY-MM-DD
  section 準備
    要件を決める :req, 2026-11-02, 3d
    設計する :des, after req, 四日
`;

/** 表示する文字の全てに改行を持つ、軸と格子の配置の 5 種類の図 */
export const AXIS_GRID_LINE_BREAKS = {
  gantt: [
    "gantt",
    "  title 図の一<br>図の二",
    "  dateFormat YYYY-MM-DD",
    "  section 節の一<br>節の二",
    "    作業の一<br>作業の二 :2026-11-02, 3d",
  ].join("\n"),
  timeline: [
    "timeline",
    "  title 図の一<br>図の二",
    "  section 節の一<br>節の二",
    "    期間の一<br>期間の二 : 出来事の一<br>出来事の二",
  ].join("\n"),
  gitGraph: [
    "gitGraph",
    '  commit id: "印の一<br>印の二" tag: "札の一<br>札の二"',
    "  branch 枝の一<br>枝の二",
    '  commit msg: "文の一<br>文の二"',
  ].join("\n"),
  journey: [
    "journey",
    "  title 図の一<br>図の二",
    "  section 節の一<br>節の二",
    "    仕事の一<br>仕事の二: 3: 人の一<br>人の二",
  ].join("\n"),
  block: [
    "block-beta",
    "  columns 1",
    '  a["箱の一<br>箱の二"]',
    '  b["保存先"]',
    '  a -- "線の一<br>線の二" --> b',
  ].join("\n"),
} as const;

/** 改行を持たない日本語 40 文字の名前（モック `docs/mock/refs/1052/assets/samples.js` の `LONG` と同じ） */
export const LONG_NAME =
  "利用者の登録から初回の請求が確定するまでの手続きをまとめて受け持つ処理のまとまり";

/** 入れ子のブロックの ID に使用する、英数字の長い名前 */
export const LONG_BLOCK_NAME =
  "feature-customer-onboarding-and-billing-confirmation";

/** 長いタグ */
export const LONG_TAG = "2026 年度の第 1 回目の公開で利用者へ案内した版";

/** 長い文字を持つ map の図（モック `docs/mock/components/map-long-text/` の見本。`name` は長い文字を入れる要素の文字） */
export const LONG_TEXT_MAPS = {
  flowchart: (name: string): string => `flowchart LR
  subgraph g1["${name}"]
    direction TB
    a[受付] --> b[審査]
  end
  subgraph g2[請求]
    c[請求書の作成]
  end
  b --> c
  c -->|差し戻す| a
`,
  state: (name: string): string => `stateDiagram-v2
  [*] --> 受付
  state "${name}" as work {
    審査 --> 承認
  }
  受付 --> 審査
`,
  class: (name: string): string => `classDiagram
  namespace ${name} {
    class 契約
    class 請求
  }
  契約 --> 請求
`,
  architecture: (name: string): string => `architecture-beta
  group app(cloud)[${name}]
  service api(server)[API] in app
  service db(database)[DB] in app
  api:R -- L:db
`,
  c4: (name: string): string => `C4Context
  System_Boundary(b1, "${name}") {
    System(api, "API", "請求を受け付ける")
  }
  Person(user, "利用者", "登録する")
  Rel(user, api, "登録する")
`,
  gitGraph: (name: string): string => `gitGraph
  commit id: "c1"
  commit id: "c2" tag: "${name === LONG_NAME ? LONG_TAG : "v1.0"}"
  branch ${name}
  commit id: "c3"
  commit id: "c4" tag: "v1.1"
  checkout main
  commit id: "c5"
  merge ${name}
`,
  journey: (name: string): string => `journey
  section ${name}
    登録する: 4: 利用者
    確認する: 3: 利用者
  section 請求
    請求書を受け取る: 5: 利用者
`,
  gantt: (name: string): string => `gantt
  dateFormat YYYY-MM-DD
  section ${name}
    審査 :a1, 2026-05-01, 1d
  section 請求
    請求書の作成 :a2, after a1, 6d
`,
  timeline: (name: string): string => `timeline
  section ${name}
    4月 : 登録
  section 請求
    5月 : 請求書
  section 準備中
    6月 : 確認
  section 要件定義
    7月 : 確認
  section 初回の請求
    8月 : 確認
`,
  block: (name: string): string => `block-beta
  columns 3
  block:${name}
    columns 2
    a["受付"] b["審査"]
  end
  c["請求"]
`,
} as const;

/** 矢じりの無い線と、対になる矢印と、端に丸・× を付ける線を持つ構成図 */
export const HEADLESS_FLOW = `flowchart LR
  A[受付] --- B[確認]
  A -.- C[保管]
  A === D[記録]
  B ---|線| E[通知]
  B -- 文 --- F[集計]
  C -. 点線 .- G[控え]
  D == 太線 === H[台帳]
  E --> I[送信]
  F -.-> J[予定]
  G ==> K[正本]
  H <--> L[照合]
  I --o M[完了]
  J --x N[中止]
`;

/** 矢じりの無い線と矢印を 1 本ずつ持つブロック図 */
export const HEADLESS_BLOCK = `block-beta
  columns 3
  a["受付"] b["確認"] c["記録"]
  a --- b
  b --> c
`;

/** 入れ子の `subgraph` を持つ ER 図 */
export const ER_SUBGRAPH = `erDiagram
  subgraph 外の枠
    顧客 {
      int id PK
    }
    subgraph 中の枠
      注文 {
        int id PK
      }
      明細 {
        int id PK
      }
    end
  end
  支払い {
    int id PK
  }
  入金 {
    int id PK
  }
  設定 {
    int id PK
  }
  顧客 ||--o{ 注文 : 行う
  注文 ||--|{ 明細 : 含む
  注文 ||--o{ 支払い : 受ける
  支払い ||--o{ 入金 : 持つ
`;

/** `ER_SUBGRAPH` の補足（枠の外の 2 つのテーブルの分類「記録」） */
export const ER_SUBGRAPH_DATA = `{
  "version": 1,
  "groups": {"記録": {"title": "記録", "tables": ["支払い", "入金"]}}
}
`;

/** 最初の map の図の表示する枠 */
export const mapViewportOf = (root: ParentNode): HTMLElement => {
  const viewport = root.querySelector<HTMLElement>(
    'figure.mdmark-diagram[data-diagram="map"] .mdmark-diagram-viewport',
  );
  if (viewport === null) throw new Error("map の図の表示する枠が無い");
  return viewport;
};

/** 最初の map の図のリサイズハンドルにフォーカスして ↓ を 2 回押し、変えた後の表示する枠の `style.height` を返却する */
export const enlargeMap = (root: ParentNode): string => {
  const handle = root.querySelector<HTMLElement>(
    'figure.mdmark-diagram[data-diagram="map"] .mdmark-diagram-resize',
  );
  if (handle === null) throw new Error("map の図のリサイズハンドルが無い");
  handle.focus();
  for (let count = 0; count < 2; count += 1) {
    handle.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
    );
  }
  return mapViewportOf(root).style.height;
};
