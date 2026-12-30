// Lantern Tide entry point (Node 22, standard library only).
// Copies game/ and screenshots/ into the output directory and writes
// dossier.json through the kit vendor library. Deterministic: sorted
// traversal, fixed permissions, no timestamps, writes only inside output.

import { copyFileSync, mkdirSync, readdirSync, statSync, writeFileSync, chmodSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

// Vendor integration point: vendor/makefun-game.ts is copied byte-identical
// from the bounty kit starter by the finisher, who confirms this call
// signature against the kit before submitting. Nothing else in this file
// depends on the vendor library's shape.
import { buildDossier } from "./vendor/makefun-game.ts";

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";

function copyTree(sourceDir: string, targetDir: string): void {
  mkdirSync(targetDir, { recursive: true });
  chmodSync(targetDir, 0o755);
  const entries = readdirSync(sourceDir, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const entry of entries) {
    if (entry.name.startsWith(".")) {
      throw new Error(`refusing to copy dotfile: ${entry.name}`);
    }
    const source = join(sourceDir, entry.name);
    const target = join(targetDir, entry.name);
    if (entry.isDirectory()) {
      copyTree(source, target);
    } else if (entry.isFile()) {
      copyFileSync(source, target);
      chmodSync(target, 0o644);
    } else {
      throw new Error(`refusing to copy non-regular file: ${relative(repoRoot, source)}`);
    }
  }
}

function writeDossier(): void {
  const caps = {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  };
  const text = buildDossier(outputDir, caps);
  const target = join(outputDir, "dossier.json");
  writeFileSync(target, text);
  chmodSync(target, 0o644);
}

function main(): void {
  if (!statSync(join(repoRoot, "game", "index.html")).isFile()) {
    throw new Error("game/index.html is missing");
  }
  mkdirSync(outputDir, { recursive: true });
  copyTree(join(repoRoot, "game"), join(outputDir, "game"));
  copyTree(join(repoRoot, "screenshots"), join(outputDir, "screenshots"));
  writeDossier();
}

main();
