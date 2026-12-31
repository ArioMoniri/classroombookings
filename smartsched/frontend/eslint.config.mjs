import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

/** names of server times: `at`, `created_at`, `updatedAt`, `lockedUntil`; not TanStack Query's `dataUpdatedAt` (a number of this browser) */
const SERVER_TIME = "/(^at|_at|_until|(?<!dataUpdated)(?<=[a-z])(At|Until))$/";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // TanStack Table/Virtual return non-memoisable functions; the compiler skips those components on purpose.
      "react-hooks/incompatible-library": "off",
    },
  },
  {
    // motion audit 2026-10-15 T5: motion's hook ignores the in-app "Reduce motion" switch (<html data-motion>)
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/lib/motion.ts", "src/components/ui/**"],
    rules: {
      "no-restricted-imports": ["error", { paths: [{ name: "motion/react", importNames: ["useReducedMotion"], message: "Use useReduce() from @/lib/motion: it also honours Settings → Appearance → Reduce motion." }] }],
    },
  },
  {
    // HB18-F01: a server time without a zone is UTC; Date reads it as the browser's local time (3 h off in Türkiye)
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/lib/server-time.ts", "src/**/*.test.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        // #256: also the camelCase names of parsed payloads (`updatedAt`, `snoozedUntil`), a bare variable of that name,
        // and either of them behind `!`, `?.`, `as`, `??` or inside a template (`${r.at}Z`: breaks once a zone is sent)
        ...["NewExpression[callee.name='Date'][arguments.length=1]", "CallExpression[callee.object.name='Date'][callee.property.name='parse']"].flatMap((call) =>
          ["", " > TSNonNullExpression.arguments", " > ChainExpression.arguments", " > TSAsExpression.arguments", " > LogicalExpression.arguments", " > TemplateLiteral.arguments"].flatMap((wrap) =>
            [`MemberExpression${wrap ? "" : ".arguments"}[property.name=${SERVER_TIME}]`, `Identifier${wrap ? "" : ".arguments"}[name=${SERVER_TIME}]`].map((value) => ({
              selector: `${call}${wrap} > ${value}`,
              message: "Read server times with serverDate() or parseServerTime() from @/lib/server-time.",
            })),
          ),
        ),
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
