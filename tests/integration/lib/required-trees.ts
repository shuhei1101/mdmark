/** 必須の列を除く 6 列の見出し */
export const REQUIRED_TREE_HEADS = [
  "キー",
  "型",
  "既定",
  "件数",
  "説明",
  "備考",
];

/** 60 文字以上の説明 */
const LONG_DESCRIPTION =
  "列の幅の指定と文字の多い列の判定を確認するため、六十文字を超える長さで記載した説明の文章で、表の中では指定した幅の範囲で複数の行に折り返して表示する。";

/** 必須の列を除く本文の行 */
const ROWS = [
  ["features.table", "bool", "true", "10", LONG_DESCRIPTION, "甲"],
  ["features.html", "bool", "false", "20", LONG_DESCRIPTION, "乙"],
  ["aliases[].id", "string", "なし", "12", LONG_DESCRIPTION, "丙"],
];

/** 必須の列の本文 */
const REQUIRED_CELLS = ["✓", "", "✓"];

/** 列の設定を持つ階層の表。`at` の位置に必須の列を入れ、`required` が偽ならマーカーから `tree.required` を除く */
const requiredTree = ({
  at,
  required = true,
}: {
  at: number;
  required?: boolean;
}): string => {
  const mark = {
    kind: "data",
    tree: {
      key: { column: "キー" },
      type: { column: "型" },
      ...(required ? { required: { column: "必須" } } : {}),
    },
    columns: {
      必須: { filter: {} },
      既定: { filter: {}, pinned: true },
      件数: { total: [{ calc: "sum" }] },
      説明: { width: { min: 20, max: 24 } },
      備考: { hidden: true },
    },
  };
  const line = ({ cells, cell }: { cells: string[]; cell: string }): string =>
    `| ${[...cells.slice(0, at), cell, ...cells.slice(at)].join(" | ")} |`;
  return [
    `<!-- table: ${JSON.stringify(mark)} -->`,
    "",
    line({ cells: REQUIRED_TREE_HEADS, cell: "必須" }),
    line({ cells: REQUIRED_TREE_HEADS.map(() => "---"), cell: "---" }),
    ...ROWS.map((...[cells, index]) =>
      line({ cells, cell: REQUIRED_CELLS[index] ?? "" }),
    ),
    "",
    "<!-- /table -->",
    "",
  ].join("\n");
};

/** 必須の列を、型の後ろ・先頭・最後に配置した 3 つの階層の表 */
export const REQUIRED_TREES = [2, 0, 6].map((at) => requiredTree({ at }));

/** 型の後ろに必須の列を持ち、マーカーに `tree.required` を持たない階層の表 */
export const TREE_WITHOUT_REQUIRED = requiredTree({ at: 2, required: false });
