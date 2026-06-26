import { Resvg } from "@resvg/resvg-js";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const releaseDir = join(root, "release");
const manifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
const version = manifest.version || "0.0.1";
const zipName = `cookie-fastpass-v${version}.zip`;

const extensionFiles = [
  "manifest.json",
  "popup.html",
  "popup.js",
  "popup.css",
];

const iconSizes = [16, 32, 48, 128];

function generateIcons(targetIconsDir) {
  mkdirSync(targetIconsDir, { recursive: true });
  const svg = readFileSync(join(root, "icons", "logo.svg"));
  cpSync(join(root, "icons", "logo.svg"), join(targetIconsDir, "logo.svg"));

  for (const size of iconSizes) {
    const resvg = new Resvg(svg, {
      fitTo: { mode: "width", value: size },
    });
    writeFileSync(join(targetIconsDir, `icon${size}.png`), resvg.render().asPng());
    console.log(`  icon${size}.png`);
  }
}

function copyExtension(distDir) {
  rmSync(distDir, { recursive: true, force: true });
  mkdirSync(distDir, { recursive: true });

  for (const file of extensionFiles) {
    cpSync(join(root, file), join(distDir, file));
  }

  console.log("生成扩展图标…");
  generateIcons(join(distDir, "icons"));
}

function createZip(distDir) {
  mkdirSync(releaseDir, { recursive: true });
  const zipPath = join(releaseDir, zipName);

  if (existsSync(zipPath)) {
    rmSync(zipPath, { force: true });
  }

  if (process.platform === "win32") {
    execSync(
      `powershell -NoProfile -Command "Compress-Archive -Path '${distDir}\\*' -DestinationPath '${zipPath}' -Force"`,
      { stdio: "inherit" }
    );
  } else {
    execSync(`cd "${distDir}" && zip -r "${zipPath}" .`, { stdio: "inherit" });
  }

  return zipPath;
}

console.log("构建浏览器扩展包…");
copyExtension(dist);
const zipPath = createZip(dist);
console.log(`\n完成:`);
console.log(`  解压目录: ${dist}`);
console.log(`  安装包:   ${zipPath}`);
