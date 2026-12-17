/**
 * Off-site backups by hand (docs/backups.md). Needs POTTED_BACKUP_KEY, and
 * the bucket variables for list/get/now.
 *
 *   pnpm --filter @potted/web backup list
 *   pnpm --filter @potted/web backup get 2026-12-14 ./restore
 *   pnpm --filter @potted/web backup open ./2026-12-14.pbak ./restore
 *   pnpm --filter @potted/web backup check 2026-12-14   (restore check, writes nothing)
 *   pnpm --filter @potted/web backup now        (uploads POTTED_DATA_DIR now)
 *
 * get and open only write the decrypted files into the folder you name;
 * they never touch a live data folder. Putting them back is a separate,
 * deliberate step (docs/backups.md).
 */
import fs from "node:fs";
import path from "node:path";
import { backupKey, offsiteConfig, restoreCheck, unpack, uploadOffsite } from "../src/lib/offsite";
import { getObject, listKeys } from "../src/lib/s3";

function writeOut(buf: Buffer, outDir: string) {
  const key = backupKey(process.env.POTTED_BACKUP_KEY ?? "");
  const bundle = unpack(buf, key);
  if (fs.existsSync(outDir) && fs.readdirSync(outDir).length) throw new Error(`${outDir} is not empty; pick an empty folder`);
  fs.mkdirSync(outDir, { recursive: true, mode: 0o700 });
  for (const [name, text] of Object.entries(bundle.files)) {
    if (!/^[a-z]+\.json$/.test(name)) throw new Error(`unexpected file in backup: ${name}`);
    fs.writeFileSync(path.join(outDir, name), text, { mode: name === "wallets.json" ? 0o600 : 0o644 });
  }
  console.log(`Backup from ${bundle.createdAt}: wrote ${Object.keys(bundle.files).join(", ")} to ${outDir}`);
}

function needConfig() {
  const { config, problem } = offsiteConfig();
  if (!config) throw new Error(problem ?? "Set POTTED_BACKUP_BUCKET and the other POTTED_BACKUP_* variables");
  return config;
}

async function main() {
  const [cmd, a, b] = process.argv.slice(2);
  if (cmd === "list") {
    for (const k of (await listKeys(needConfig().target, "potted/")).sort()) console.log(k);
  } else if (cmd === "get" && a && b) {
    const key = a.includes("/") ? a : `potted/${a.replace(/\.pbak$/, "")}.pbak`;
    writeOut(await getObject(needConfig().target, key), b);
  } else if (cmd === "check" && a) {
    const key = a.includes("/") ? a : `potted/${a.replace(/\.pbak$/, "")}.pbak`;
    const buf = fs.existsSync(a) ? fs.readFileSync(a) : await getObject(needConfig().target, key);
    const r = await restoreCheck(buf, backupKey(process.env.POTTED_BACKUP_KEY ?? ""));
    console.log(`Restore check passed for the backup from ${r.createdAt}: ${r.users} accounts, ${r.challenges} challenges, ${r.pledges} pledges, ${r.walletKeys} wallet keys that match their addresses.`);
  } else if (cmd === "open" && a && b) {
    writeOut(fs.readFileSync(a), b);
  } else if (cmd === "now") {
    const ok = await uploadOffsite({ config: needConfig() });
    if (!ok) throw new Error("upload failed (see the error above)");
    console.log("Uploaded.");
  } else {
    console.log("Usage: backup list | get <day> <empty folder> | open <file.pbak> <empty folder> | check <day or file.pbak> | now");
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
