import js from "@eslint/js"
import globals from "globals"
import reactHooks from "eslint-plugin-react-hooks"
import reactRefresh from "eslint-plugin-react-refresh"
import tseslint from "typescript-eslint"
import { defineConfig, globalIgnores } from "eslint/config"

const onlyConnect =
  "The page and the server talk through ConnectRPC only: add a method to a .proto file, run `mise run gen`, and call it from web/src/lib/server.ts."

export default defineConfig([
  globalIgnores([
    "**/dist",
    "web/src/gen",
    "reports",
    ".agents",
    ".claude",
    "plugin/.claude-plugin",
    // Written by scripts/build.sh.
    "plugin/hooks/tools.js",
  ]),
  { linterOptions: { reportUnusedDisableDirectives: "error" } },
  {
    files: ["**/*.js"],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.es2024 },
  },
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
    },
    rules: {
      "react-refresh/only-export-components": "off",
    },
  },
  // Beyond that, a person or an AI no longer sees the whole of it, and breaks what it did not read.
  {
    files: ["**/*.{js,ts,tsx}"],
    rules: {
      complexity: ["error", 20],
      "max-depth": ["error", 4],
      "max-lines": ["error", 600],
      "max-lines-per-function": [
        "error",
        { max: 300, skipBlankLines: true, skipComments: true },
      ],
    },
  },
  // The rules that read the types find what fails without a word: a promise nobody waits for, a case left out.
  {
    files: ["{web,e2e,scripts}/**/*.{ts,tsx}"],
    extends: [tseslint.configs.recommendedTypeCheckedOnly],
    languageOptions: { parserOptions: { projectService: true } },
    rules: {
      // React waits for the handlers that return a promise.
      "@typescript-eslint/no-misused-promises": [
        "error",
        { checksVoidReturn: { attributes: false } },
      ],
      "@typescript-eslint/switch-exhaustiveness-check": [
        "error",
        { considerDefaultExhaustiveForUnions: true },
      ],
      "@typescript-eslint/no-deprecated": "error",
      // A number or a date in a text is wanted.
      "@typescript-eslint/restrict-template-expressions": "off",
    },
  },
  {
    files: ["e2e/**/*.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "CallExpression[callee.name='expect'] > AwaitExpression > CallExpression[callee.name='links']",
          message:
            "The server may not have saved the links yet: `await expect.poll(links).toEqual(…)`.",
        },
      ],
    },
  },
  {
    files: ["web/src/**/*.{ts,tsx}"],
    rules: {
      "@typescript-eslint/no-non-null-assertion": "error",
      "@typescript-eslint/no-unnecessary-condition": "error",
      "no-restricted-globals": [
        "error",
        ...["fetch", "XMLHttpRequest", "WebSocket", "EventSource"].map(
          (name) => ({ name, message: onlyConnect })
        ),
      ],
    },
  },
])
