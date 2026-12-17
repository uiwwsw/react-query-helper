import { readFileSync } from "node:fs";

const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const ref = process.env.GITHUB_EVENT_NAME === "workflow_dispatch" &&
  process.env.GITHUB_REF === "refs/heads/main"
  ? `refs/tags/${process.env.RELEASE_TAG}`
  : process.env.GITHUB_REF;
if (!/^\d+\.\d+\.\d+$/.test(version) || ref !== `refs/tags/v${version}`) {
  throw new Error(
    `Publish requires tag v${version} matching package.json; received ${ref}.`,
  );
}
console.log(`Verified release tag v${version}.`);
