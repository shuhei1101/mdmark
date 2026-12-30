// よく使用する名前のみを持ち、無い名前は記載の警告で知らせる
/** Mermaid に記載したアイコンの名前から Lucide のアイコンの名前を引く表（外部のアイコン集の名前は、頭を `ICON_SET_ALIASES` でまとめた `{頭}:{名前}`） */
export const MAP_ICON_NAMES: Readonly<Record<string, string>> = {
  cloud: "cloud",
  database: "database",
  disk: "hard-drive",
  internet: "globe",
  server: "server",
  "fa:cloud": "cloud",
  "mdi:cloud": "cloud",
  "logos:aws": "cloud",
  "logos:google-cloud": "cloud",
  "logos:microsoft-azure": "cloud",
  "fa:database": "database",
  "mdi:database": "database",
  "logos:aws-rds": "database",
  "logos:aws-dynamodb": "database",
  "logos:aws-aurora": "database",
  "logos:postgresql": "database",
  "logos:mysql": "database",
  "logos:redis": "database",
  "logos:mongodb": "database",
  "fa:hard-drive": "hard-drive",
  "fa:globe": "globe",
  "mdi:web": "globe",
  "logos:aws-cloudfront": "globe",
  "fa:server": "server",
  "mdi:server": "server",
  "logos:aws-ec2": "server",
  "logos:nginx": "server",
  "logos:nodejs-icon": "server",
  "fa:user": "user",
  "fa:user-tie": "user",
  "mdi:account": "user",
  "fa:users": "users",
  "mdi:account-group": "users",
  "fa:building": "building",
  "fa:envelope": "mail",
  "mdi:email": "mail",
  "fa:lock": "lock",
  "mdi:lock": "lock",
  "fa:key": "key",
  "mdi:key": "key",
  "fa:gear": "settings",
  "fa:cog": "settings",
  "mdi:cog": "settings",
  "fa:bell": "bell",
  "mdi:bell": "bell",
  "logos:aws-sns": "bell",
  "fa:desktop": "monitor",
  "mdi:monitor": "monitor",
  "fa:laptop": "laptop",
  "fa:mobile": "smartphone",
  "fa:mobile-screen": "smartphone",
  "mdi:cellphone": "smartphone",
  "fa:code": "code",
  "logos:python": "code",
  "fa:terminal": "terminal",
  "fa:file": "file",
  "mdi:file": "file",
  "fa:folder": "folder",
  "mdi:folder": "folder",
  "fa:box": "box",
  "fa:cube": "box",
  "mdi:cube": "box",
  "fa:cubes": "boxes",
  "fa:network-wired": "network",
  "logos:aws-api-gateway": "network",
  "fa:shield": "shield",
  "fa:chart-bar": "chart-column",
  "fa:magnifying-glass": "search",
  "fa:search": "search",
  "fa:house": "house",
  "fa:home": "house",
  "fa:cart-shopping": "shopping-cart",
  "fa:shopping-cart": "shopping-cart",
  "fa:credit-card": "credit-card",
  "fa:clock": "clock",
  "fa:calendar": "calendar",
  "fa:link": "link",
  "fa:image": "image",
  "fa:upload": "upload",
  "fa:download": "download",
  "fa:robot": "bot",
  "fa:truck": "truck",
  "fa:microchip": "cpu",
  "fa:list": "list",
  "logos:aws-sqs": "list",
  "fa:table": "table",
  "fa:comment": "message-square",
  "mdi:message-text": "message-square",
  "mdi:api": "webhook",
  "logos:aws-lambda": "zap",
  "logos:aws-s3": "archive",
  "logos:aws-glacier": "archive",
  "logos:docker": "container",
  "logos:docker-icon": "container",
  "logos:kubernetes": "ship-wheel",
  "logos:react": "atom",
  "logos:git-icon": "git-branch",
};

/** 外部のアイコン集の名前の頭を、対応表の頭にまとめる表 */
export const ICON_SET_ALIASES: Readonly<Record<string, string>> = {
  fas: "fa",
  far: "fa",
  fal: "fa",
  fad: "fa",
  fab: "fa",
  "fa6-solid": "fa",
  "fa6-regular": "fa",
  "fa6-brands": "fa",
  "fa-solid": "fa",
  "fa-regular": "fa",
  "fa-brands": "fa",
};

/** 対応表に無い外部のアイコン集の名前と、Lucide に無い名前の代わりに描くアイコン */
export const MAP_DEFAULT_ICON = "box";

/** 分岐のノードの種類の行に描くアイコン */
export const MAP_DECISION_ICON = "split";

/** Mermaid に記載したアイコンの名前を、描く Lucide のアイコンの名前と、対応表で引けたかにする。`lucideNames` は点検だけが指定し、`:` を含まない名前が Lucide にあるかを確かめる */
export const lucideIconOf = ({
  name,
  lucideNames,
}: {
  name: string;
  lucideNames?: ReadonlySet<string> | undefined;
}): { icon: string; known: boolean } => {
  const normalized = name.trim().toLowerCase();
  const separator = normalized.indexOf(":");
  if (separator < 0) {
    const mapped = MAP_ICON_NAMES[normalized];
    if (mapped !== undefined) return { icon: mapped, known: true };
    if (lucideNames !== undefined && !lucideNames.has(normalized))
      return { icon: MAP_DEFAULT_ICON, known: false };
    return { icon: normalized, known: true };
  }
  const set = normalized.slice(0, separator);
  const key = `${ICON_SET_ALIASES[set] ?? set}:${normalized.slice(separator + 1)}`;
  const mapped = MAP_ICON_NAMES[key];
  return mapped === undefined
    ? { icon: MAP_DEFAULT_ICON, known: false }
    : { icon: mapped, known: true };
};
