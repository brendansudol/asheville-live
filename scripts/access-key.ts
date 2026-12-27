// Read and write only through pipes to avoid password history and terminal output.
import { readFileSync } from "node:fs";
import { createRecord } from "./family/credentials";

if (process.stdin.isTTY || process.stdout.isTTY) {
  console.error("Pipe a password in and send the result to your secret manager. See README.md.");
  process.exitCode = 1;
} else {
  createRecord(readFileSync(0, "utf8").trim())
    .then((record) => process.stdout.write(record))
    .catch(() => {
      console.error("Use a single password of 12 to 128 characters.");
      process.exitCode = 1;
    });
}
