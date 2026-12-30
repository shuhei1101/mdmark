/** 図の中身のノード 1 つの、形状と文字の収まり */
export type OutlineNode = {
  id: string;
  shape: string;
  /** 文字の矩形の四隅が、輪郭（四角は枠）の内側にあるか */
  inside: boolean;
};

/** 線の端 1 つと、つなぐノードの輪郭との距離（px） */
export type OutlineEnd = {
  wire: string;
  node: string;
  shape: string;
  gap: number;
};

/** 構成図のノードの形状と文字の収まり、線の端と輪郭の距離を読む。Playwright の `evaluate` でブラウザに渡すため、外の値を参照しない */
export const outlineFactsOf = (
  stage: Element,
): { nodes: OutlineNode[]; ends: OutlineEnd[] } => {
  const nodes = [
    ...stage.querySelectorAll<HTMLElement>(".mdmark-diagram-node[data-node]"),
  ];
  const toLocal = ({
    path,
    x,
    y,
  }: {
    path: SVGGraphicsElement;
    x: number;
    y: number;
  }): DOMPoint =>
    new DOMPoint(x, y).matrixTransform(path.getScreenCTM()?.inverse());
  const insideOf = (node: HTMLElement): boolean => {
    const name = node.querySelector(".mdmark-diagram-node-name");
    if (!name) return false;
    const range = document.createRange();
    range.selectNodeContents(name);
    const { left, right, top, bottom } = range.getBoundingClientRect();
    const face = [
      ...node.querySelectorAll<SVGPathElement>(".mdmark-node-outline-face"),
    ].at(-1);
    const box = node.getBoundingClientRect();
    return [left, right].every((x) =>
      [top, bottom].every((y) =>
        face
          ? face.isPointInFill(toLocal({ path: face, x, y }))
          : x >= box.left && x <= box.right && y >= box.top && y <= box.bottom,
      ),
    );
  };
  /** 画面の点から、ノードを描く線までの最も短い距離 */
  const gapOf = ({
    node,
    x,
    y,
  }: {
    node: HTMLElement;
    x: number;
    y: number;
  }): number => {
    const paths = [
      ...node.querySelectorAll<SVGPathElement>(
        ".mdmark-node-outline-face, .mdmark-node-outline-line, .mdmark-node-outline-solid",
      ),
    ];
    if (paths.length === 0) {
      const box = node.getBoundingClientRect();
      const dx = Math.max(box.left - x, 0, x - box.right);
      const dy = Math.max(box.top - y, 0, y - box.bottom);
      const depth = Math.min(
        x - box.left,
        box.right - x,
        y - box.top,
        box.bottom - y,
      );
      return dx + dy > 0 ? Math.hypot(dx, dy) : depth;
    }
    return Math.min(
      ...paths.map((path) => {
        const at = toLocal({ path, x, y });
        const length = path.getTotalLength();
        const count = Math.ceil(length * 2);
        return Math.min(
          ...Array.from({ length: count + 1 }, (...[, index]) => {
            const point = path.getPointAtLength((length * index) / count);
            return Math.hypot(point.x - at.x, point.y - at.y);
          }),
        );
      }),
    );
  };
  const ends = [
    ...stage.querySelectorAll<SVGPathElement>(
      "path.mdmark-diagram-wire[data-wire]",
    ),
  ].flatMap((path) => {
    const wire = path.dataset["wire"] ?? "";
    const [from = "", to = ""] = wire.replace(/#\d+$/, "").split("->");
    const matrix = path.getScreenCTM();
    return [
      { id: from, at: 0 },
      { id: to, at: path.getTotalLength() },
    ].flatMap(({ id, at }) => {
      const node = nodes.find((item) => item.dataset["node"] === id);
      if (!node || !matrix) return [];
      const { x, y } = path.getPointAtLength(at).matrixTransform(matrix);
      return [
        {
          wire,
          node: id,
          shape: node.dataset["mermaidShape"] ?? "",
          gap: gapOf({ node, x, y }),
        },
      ];
    });
  });
  return {
    nodes: nodes.map((node) => ({
      id: node.dataset["node"] ?? "",
      shape: node.dataset["mermaidShape"] ?? "",
      inside: insideOf(node),
    })),
    ends,
  };
};

/** 輪郭の全体に枠線を持たない形状と、名前を輪郭の外に描く形状。線の端と描いた線の距離の確認から除く */
export const OPEN_SHAPES: ReadonlySet<string> = new Set([
  "datastore",
  "text",
  "brace",
  "brace-r",
  "braces",
  "person",
]);
