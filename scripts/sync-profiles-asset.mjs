#!/usr/bin/env node
/**
 * Uploads profiles/shared-profiles.json to the stack's asset library, inside the "Bynder Profiles"
 * folder. The first run creates the asset. Later runs replace the file on that same asset, so its
 * UID does not change and App Configuration's `profilesAssetUid` keeps working.
 *
 * Needs a Contentstack Management Token (not a delivery token). Put these in `.env.contentstack`
 * (gitignored) or export them:
 *   CONTENTSTACK_API_KEY=...
 *   CONTENTSTACK_MANAGEMENT_TOKEN=...
 *   CONTENTSTACK_API_HOST=api.contentstack.io   (optional; use eu-api.contentstack.io for EU stacks)
 *
 * Run: npm run profiles:sync
 */
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const FOLDER_TITLE = "Bynder Profiles";
const FILE_NAME = "shared-profiles.json";
const here = dirname(fileURLToPath(import.meta.url));
const FILE_PATH = join(here, "..", "profiles", FILE_NAME);

const apiKey = process.env.CONTENTSTACK_API_KEY;
const token = process.env.CONTENTSTACK_MANAGEMENT_TOKEN;
const host = (process.env.CONTENTSTACK_API_HOST || "api.contentstack.io").replace(/^https?:\/\//, "");
if (!apiKey || !token) {
  console.error("Set CONTENTSTACK_API_KEY and CONTENTSTACK_MANAGEMENT_TOKEN (see .env.contentstack).");
  process.exit(1);
}

const base = `https://${host}/v3`;
const headers = { api_key: apiKey, authorization: token };

async function cma(method, path, body) {
  const response = await fetch(`${base}${path}`, { method, headers, body });
  const text = await response.text();
  const data = text ? JSON.parse(text) : {};
  if (!response.ok) {
    throw new Error(`${method} ${path} failed (${response.status}): ${data.error_message ?? text}`);
  }
  return data;
}

function query(filter) {
  return `?query=${encodeURIComponent(JSON.stringify(filter))}`;
}

async function findFolder() {
  const data = await cma("GET", `/assets${query({ is_dir: true, title: FOLDER_TITLE })}`);
  const matches = (data.assets ?? []).filter((item) => item.title === FOLDER_TITLE);
  if (matches.length !== 1) {
    throw new Error(`Expected one folder named "${FOLDER_TITLE}", found ${matches.length}.`);
  }
  return matches[0].uid;
}

async function findExistingAsset(folderUid) {
  const data = await cma("GET", `/assets${query({ title: FILE_NAME })}`);
  const matches = (data.assets ?? []).filter((item) => item.title === FILE_NAME && item.parent_uid === folderUid);
  if (matches.length > 1) {
    throw new Error(`More than one "${FILE_NAME}" in "${FOLDER_TITLE}". Delete the extras and run again.`);
  }
  return matches[0] ?? null;
}

async function main() {
  const text = await readFile(FILE_PATH, "utf8");
  // Parse-only check here; the test suite validates the profile rules.
  JSON.parse(text);
  const file = new Blob([text], { type: "application/json" });

  const folderUid = await findFolder();
  const existing = await findExistingAsset(folderUid);

  const form = new FormData();
  form.append("asset[upload]", file, FILE_NAME);

  if (existing) {
    const data = await cma("PUT", `/assets/${existing.uid}`, form);
    console.log(`Replaced ${FILE_NAME} in "${FOLDER_TITLE}".`);
    console.log(`UID: ${data.asset.uid}`);
    console.log(`URL: ${data.asset.url}`);
    return;
  }

  form.append("asset[parent_uid]", folderUid);
  form.append("asset[title]", FILE_NAME);
  const data = await cma("POST", "/assets", form);
  console.log(`Uploaded ${FILE_NAME} to "${FOLDER_TITLE}".`);
  console.log(`UID: ${data.asset.uid}`);
  console.log(`URL: ${data.asset.url}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
