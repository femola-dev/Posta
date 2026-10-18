// Lint: typescript-eslint's recommended rules and the Rules of Hooks for
// Posta's own code; for the forked Toolcraft runtime (src/toolcraft) only the
// hook rules and real errors, so its code isn't reformatted wholesale.
import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

const hookRules = {
  "react-hooks/exhaustive-deps": "error",
  "react-hooks/rules-of-hooks": "error",
};

export default tseslint.config(
  {
    ignores: [
      "dist/**",
      "public/builds/**",
      "test-results/**",
      "playwright-report/**",
      "docs/**",
      "toolcraft/**",
      "src/toolcraft/integrations/vgpu/**",
      "**/vendor/**",
      "**/*.bundle.js",
      // 3D model import and rendering, which Posta doesn't use (being removed).
      "src/toolcraft/runtime/model-import/**",
      "src/toolcraft/runtime/react/model-rendering/**",
      "src/toolcraft/runtime/modules/built-ins/model-3d/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser } },
    plugins: { "react-hooks": reactHooks },
    rules: {
      ...hookRules,
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", caughtErrors: "none", destructuredArrayIgnorePattern: "^_", ignoreRestSiblings: true, varsIgnorePattern: "^_" }],
    },
  },
  {
    // The forked runtime keeps its own style; only hook rules and real errors.
    files: ["src/toolcraft/**"],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-this-alias": "off",
      "@typescript-eslint/no-unused-vars": "off",
      "no-case-declarations": "off",
      "no-cond-assign": "off",
      "no-control-regex": "off",
      "no-empty": "off",
      "no-useless-assignment": "off",
      "no-useless-escape": "off",
      "prefer-const": "off",
      "preserve-caught-error": "off",
    },
  },
  {
    files: ["*.{js,mjs,ts}", "scripts/**", "tools/**", "e2e/**", "playwright*.ts", "vite.config.ts"],
    languageOptions: { globals: { ...globals.node } },
  },
);
