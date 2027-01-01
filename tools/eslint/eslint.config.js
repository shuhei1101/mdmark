import { fileURLToPath } from "node:url";
import { defineConfig } from "eslint/config";
import betterTailwindcss from "eslint-plugin-better-tailwindcss";
import boundaries from "eslint-plugin-boundaries";
import importX from "eslint-plugin-import-x";
import jsxA11y from "eslint-plugin-jsx-a11y";
import reactHooks from "eslint-plugin-react-hooks";
import sonarjs from "eslint-plugin-sonarjs";
import tseslint from "typescript-eslint";
import { testCommentRule } from "../../scripts/test-comment-rule.ts";

/** リポジトリの直下（`files` と plugin のパスの基準） */
const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));
/** ESLint を適用する Webview のフォルダ */
const WEBVIEW = "vscode/src/webview";
/** 複雑さと記載方法の規則を適用する TypeScript */
const COMPLEXITY_FILES = [
  "src/**/*.ts",
  "scripts/**/*.ts",
  "vscode/src/**/*.{ts,tsx}",
  "vscode/scripts/**/*.ts",
  "plugin/**/*.ts",
  "tests/**/*.{ts,tsx}",
  "vscode/tests/**/*.{ts,tsx}",
];

/** テストの直前のコメントの規則を適用するテスト */
const TEST_FILES = [
  "tests/**/*.test.{ts,tsx}",
  "vscode/tests/**/*.test.{ts,tsx}",
];

/** tsconfig の対象から除外したため、型の情報を使用する規則を適用しない TypeScript */
const TYPE_CHECK_IGNORES = [
  "tests/integration/ClaudeCodeプラグイン/mdmark-style/**",
];

/** `as` で断定してよい DOM の型の名前 */
const DOM_TYPE_NAME =
  "/^(HTML\\w*Element|SVG\\w*Element|Element|Node|Text|ShadowRoot|Document|DocumentFragment|EventTarget|\\w*Event)$/";
/** DOM の型の参照 */
const DOM_TYPE = `TSTypeReference[typeName.name=${DOM_TYPE_NAME}]`;
/** `as` で断定してよい型（`const`・DOM の型・DOM の型と `null` だけの union・DOM の型の配列） */
const ALLOWED_ASSERTION_TYPE = [
  "TSTypeReference[typeName.name='const']",
  DOM_TYPE,
  `TSUnionType:not(:has(> :not(${DOM_TYPE}, TSNullKeyword)))`,
  `TSArrayType[elementType.typeName.name=${DOM_TYPE_NAME}]`,
].join(", ");

/** `interface` を除く、記載方法で禁じる構文 */
const RESTRICTED_SYNTAX = [
  {
    selector: "TSEnumDeclaration",
    message:
      "enum は使用せず、文字列のユニオン型か as const のオブジェクトで記載する（TypeScript のスタイル type-02）",
  },
  {
    selector:
      "ClassDeclaration[superClass=null], ClassExpression[superClass=null]",
    message:
      "クラスは使用せず、関数とオブジェクトで記載する。Error の派生・カスタム要素・ライブラリの型を継承するクラスだけ使用してよい（TypeScript のスタイル function-01）",
  },
  {
    selector: "TSTypeAssertion",
    message:
      "<T>x の型の断定は使用せず、型の注釈か unknown で受けて絞る（TypeScript のスタイル type-05）",
  },
  {
    selector: `TSAsExpression:not(:has(> :matches(${ALLOWED_ASSERTION_TYPE})))`,
    message:
      "as の型の断定は、as const と DOM の型だけに使用する。ほかは型の注釈か unknown で受けて絞る（TypeScript のスタイル type-05）",
  },
];

/** `declare global`・`declare module` の外の `interface` を禁じる構文 */
const RESTRICTED_INTERFACE = {
  selector:
    "TSInterfaceDeclaration:not(TSModuleDeclaration TSInterfaceDeclaration)",
  message:
    "interface は使用せず、type で記載する。ライブラリの拡張と declaration merging だけ使用してよい（TypeScript のスタイル type-01）",
};

export default defineConfig([
  {
    basePath: REPO_ROOT,
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      // 結合テストが取得した VS Code 本体と、結合テストのビルドの出力
      "vscode/.vscode-test/**",
      "vscode/out/**",
      "**/*.{js,mjs,cjs}",
    ],
  },
  {
    basePath: REPO_ROOT,
    files: COMPLEXITY_FILES,
    languageOptions: { parser: tseslint.parser },
    plugins: {
      sonarjs,
      "@typescript-eslint": tseslint.plugin,
      "import-x": importX,
    },
    rules: {
      // 呼び出し元が引数を決める関数（`sort`・`reduce` など）は、除外せずに残余引数で受けて分割代入する
      // 要素を探して返却する関数は、型引数では実際の要素を確認できないため、要素のコンストラクターを受けて `instanceof` で絞る
      // 認知的複雑度と深さは規則の既定、引数は 1 つのオブジェクトで受けるため 1 にする
      complexity: ["error", 10],
      "max-depth": ["error", 4],
      "max-params": ["error", 1],
      "sonarjs/cognitive-complexity": ["error", 15],
      "func-style": ["error", "expression"],
      "@typescript-eslint/no-non-null-assertion": "error",
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": "error",
      "import-x/no-default-export": "error",
      "no-restricted-syntax": [
        "error",
        ...RESTRICTED_SYNTAX,
        RESTRICTED_INTERFACE,
      ],
    },
  },
  {
    basePath: REPO_ROOT,
    files: COMPLEXITY_FILES,
    ignores: TYPE_CHECK_IGNORES,
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: REPO_ROOT,
      },
    },
    rules: {
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      // キーを除いたオブジェクトを残余で作る書き方と、型の述語だけに使用する引数を認める
      "@typescript-eslint/no-unused-vars": [
        "error",
        { ignoreRestSiblings: true, argsIgnorePattern: "^_" },
      ],
      // Standard Schema の仕様の型の複製（型だけの declare namespace）を認める
      "@typescript-eslint/no-namespace": ["error", { allowDeclarations: true }],
      "@typescript-eslint/consistent-type-assertions": [
        "error",
        { assertionStyle: "as", objectLiteralTypeAssertions: "never" },
      ],
    },
  },
  {
    basePath: REPO_ROOT,
    files: TEST_FILES,
    plugins: { local: { rules: { "test-comment": testCommentRule } } },
    rules: { "local/test-comment": "error" },
  },
  {
    // mod の `$` を受け取る関数は、`claude plugin validate` が最上位の `function` 宣言と先頭の引数の `$` だけを認める
    basePath: REPO_ROOT,
    files: ["src/mdmark-style/**/*.ts"],
    rules: {
      "func-style": "off",
      "max-params": ["error", 3],
    },
  },
  {
    // テストで型を検めずに受ける唯一の関数。`T` を戻り値だけに持つのが目的
    basePath: REPO_ROOT,
    files: ["tests/unchecked.ts", "vscode/tests/unchecked.ts"],
    rules: {
      "@typescript-eslint/no-unnecessary-type-parameters": "off",
    },
  },
  {
    basePath: REPO_ROOT,
    files: ["**/*.d.ts"],
    rules: {
      "import-x/no-default-export": "off",
      "no-restricted-syntax": ["error", ...RESTRICTED_SYNTAX],
    },
  },
  {
    basePath: REPO_ROOT,
    files: ["**/*.stories.{ts,tsx}"],
    rules: {
      "import-x/no-default-export": "off",
    },
  },
  {
    basePath: REPO_ROOT,
    files: [`${WEBVIEW}/**/*.{ts,tsx}`],
    extends: [
      reactHooks.configs.flat["recommended-latest"],
      jsxA11y.flatConfigs.recommended,
    ],
    plugins: {
      boundaries,
      "better-tailwindcss": betterTailwindcss,
    },
    settings: {
      "boundaries/root-path": REPO_ROOT,
      "boundaries/elements": [
        { type: "app", pattern: `${WEBVIEW}/app`, partialMatch: false },
        {
          type: "features",
          pattern: `${WEBVIEW}/features`,
          partialMatch: false,
        },
        { type: "shared", pattern: `${WEBVIEW}/shared`, partialMatch: false },
        { type: "testing", pattern: `${WEBVIEW}/testing`, partialMatch: false },
      ],
      "boundaries/files": [
        { pattern: "**/*.stories.{ts,tsx}", category: "story" },
      ],
      "better-tailwindcss": {
        entryPoint: `${REPO_ROOT}${WEBVIEW}/shared/styles/panel.css`,
      },
    },
    rules: {
      "jsx-a11y/tabindex-no-positive": "error",
      "jsx-a11y/no-noninteractive-tabindex": "error",
      "jsx-a11y/interactive-supports-focus": "error",
      "jsx-a11y/click-events-have-key-events": "error",
      "jsx-a11y/no-autofocus": "error",
      "boundaries/dependencies": [
        "error",
        {
          default: "disallow",
          policies: [
            {
              from: { element: { type: "app" } },
              allow: {
                to: { element: { types: ["app", "features", "shared"] } },
              },
            },
            {
              from: { element: { type: "features" } },
              allow: { to: { element: { types: ["features", "shared"] } } },
            },
            {
              from: { element: { type: "shared" } },
              allow: { to: { element: { type: "shared" } } },
            },
            {
              from: { element: { type: "testing" } },
              allow: {
                to: { element: { types: ["features", "shared", "testing"] } },
              },
            },
            {
              from: { file: { categories: "story" } },
              allow: { to: { element: { type: "testing" } } },
            },
          ],
        },
      ],
      ...betterTailwindcss.configs["recommended-error"].rules,
      "better-tailwindcss/enforce-consistent-line-wrapping": "off",
      "better-tailwindcss/no-unknown-classes": [
        "error",
        { ignore: ["^mdmark-"] },
      ],
      "better-tailwindcss/no-restricted-classes": [
        "error",
        {
          restrict: [
            {
              pattern: "\\[",
              message:
                "任意値の class は使用せず、トークンか @utility で記載する",
            },
          ],
        },
      ],
    },
  },
]);
