/** mdmark の記法で記載する文書のファイル名の末尾 */
export const MARK_MARKDOWN_SUFFIX = ".mark.md";

/** スキームを持つ URL（`https:`・`mailto:` など）を見分ける正規表現 */
const SCHEME_PATTERN = /^[a-z][a-z0-9+.-]*:/i;

/** `.` と空の要素を除き、`/` で区切ったパスにそろえる（`./a//b.md` → `a/b.md`） */
export const normalizePath = (path: string): string => {
  return path
    .split("/")
    .filter((segment) => segment !== "" && segment !== ".")
    .join("/");
};

/** パスのファイル名から最後の拡張子を除いたもの（`使い方/guide.md` → `guide`） */
export const fileTitle = (path: string): string => {
  const name = normalizePath(path).split("/").at(-1) ?? "";
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
};

/** パスのフォルダの要素（ファイル名を除く） */
const directoryOf = (path: string): string[] => {
  return normalizePath(path).split("/").filter(Boolean).slice(0, -1);
};

/** パーセントエンコードを戻す。戻せないときは、そのまま比べる */
const decodeOrKeep = (target: string): string => {
  try {
    return decodeURI(target);
  } catch {
    return target;
  }
};

/** 文書の `path` を基準に、本文のリンクの `href` を索引のファイルからのパスにする。参照にしないリンクは `undefined` */
export const resolveLink = ({
  fromPath,
  href,
}: {
  fromPath: string;
  href: string;
}): string | undefined => {
  if (href.startsWith("/") || SCHEME_PATTERN.test(href)) {
    return undefined;
  }
  const target = href.split(/[?#]/)[0] ?? "";
  if (target === "") {
    return undefined;
  }
  const segments = directoryOf(fromPath);
  for (const segment of decodeOrKeep(target).split("/")) {
    if (segment === "" || segment === ".") {
      continue;
    }
    if (segment === "..") {
      // 索引のフォルダの外へ出るリンクは参照にしない
      if (segments.pop() === undefined) {
        return undefined;
      }
    } else {
      segments.push(segment);
    }
  }
  return segments.join("/");
};

/** 描く文書の `path` から参照先の `path` を指す相対パスを作る。描く文書の `path` が無ければ参照先のまま */
export const relativeHref = ({
  fromPath,
  toPath,
}: {
  fromPath: string | undefined;
  toPath: string;
}): string => {
  if (fromPath === undefined) {
    return toPath;
  }
  const from = directoryOf(fromPath);
  const to = normalizePath(toPath).split("/");
  let common = 0;
  while (
    common < from.length &&
    common < to.length - 1 &&
    from[common] === to[common]
  ) {
    common += 1;
  }
  const ups = Array.from({ length: from.length - common }, () => "..");
  return [...ups, ...to.slice(common)].join("/");
};

/** パスが mdmark の記法で記載する文書（`MARK_MARKDOWN_SUFFIX` で終わる）か */
export const isMarkMarkdown = (path: string): boolean => {
  return path.endsWith(MARK_MARKDOWN_SUFFIX);
};

/** `.` を除き、`..` を手前の要素と打ち消す。索引のフォルダより上へ出る `..` は先頭に残す */
const resolveSegments = (segments: string[]): string[] => {
  const resolved: string[] = [];
  for (const segment of segments) {
    if (segment === "" || segment === ".") {
      continue;
    }
    const last = resolved.at(-1);
    if (segment === ".." && last !== undefined && last !== "..") {
      resolved.pop();
    } else {
      resolved.push(segment);
    }
  }
  return resolved;
};

/** リンク先を書き換えないか。URL・`/` で始まるパス・同じ文書を基準に記載したリンク先は変えない */
const keepsHref = ({
  href,
  basePath,
  ownPath,
}: {
  href: string;
  basePath: string | undefined;
  ownPath: string | undefined;
}): boolean => {
  if (href.startsWith("/") || SCHEME_PATTERN.test(href)) {
    return true;
  }
  return (
    basePath !== undefined &&
    ownPath !== undefined &&
    normalizePath(basePath) === normalizePath(ownPath)
  );
};

/** リンク先を、パスと、`?`・`#` 以降に分ける */
const splitHref = (href: string): { target: string; rest: string } => {
  const split = href.search(/[?#]/);
  return split === -1
    ? { target: href, rest: "" }
    : { target: href.slice(0, split), rest: href.slice(split) };
};

/** `basePath` の文書（無ければ索引のファイル）を基準に記載したリンク先を、`ownPath` の文書からのリンク先にする。URL と `/` で始まるパスは変えず、`?`・`#` 以降はそのまま付ける */
export const rebaseHref = ({
  href,
  basePath,
  ownPath,
}: {
  href: string;
  basePath: string | undefined;
  ownPath: string | undefined;
}): string => {
  if (keepsHref({ href, basePath, ownPath })) {
    return href;
  }
  const { target, rest } = splitHref(href);
  if (target === "") {
    return basePath === undefined
      ? href
      : `${relativeHref({ fromPath: ownPath, toPath: basePath })}${rest}`;
  }
  const base = basePath === undefined ? [] : directoryOf(basePath);
  const toPath = resolveSegments([...base, ...target.split("/")]).join("/");
  const slash = target.endsWith("/") ? "/" : "";
  return `${relativeHref({ fromPath: ownPath, toPath })}${slash}${rest}`;
};
