import { defineConfig } from "eslint/config";
import next from "@next/eslint-plugin-next";
import hooks from "eslint-plugin-react-hooks";
import ts from "typescript-eslint";

export default defineConfig([
  ...ts.configs.recommended,
  hooks.configs.flat.recommended,
  next.configs["core-web-vitals"],
  {
    // Each preview is a short-lived blob URL, already resized by the frame route.
    rules: { "@next/next/no-img-element": "off" },
  },
]);
