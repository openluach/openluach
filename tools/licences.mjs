// Écrit les licences des bibliothèques embarquées, lues par la page « À propos » : node tools/licences.mjs
// À relancer quand une dépendance change. Rien n'est téléchargé.
import { execFileSync } from "node:child_process";
import { copyFileSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const out = "web/admin/public/";
/** Outils de développement que pnpm compte à tort dans l'application. */
const NOT_SHIPPED = /^(@types\/|typescript$|csstype$)/;
const found = JSON.parse(execFileSync("pnpm", ["--filter", "@openluach/admin", "--filter", "@openluach/display", "licenses", "list", "--prod", "--json"], { encoding: "utf8" }));

const MIT = `Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;

const groups = new Map();
const add = (name, license, text) => {
  const key = text.trim();
  if (!groups.has(key)) groups.set(key, { license, names: [] });
  groups.get(key).names.push(name);
};
const missing = [];
/** Le paquet ne livre pas son texte : celui de la licence MIT, avec son auteur. */
const withoutFile = (p, license) => {
  if (license !== "MIT") throw new Error(`${p.name} : texte de licence ${license} à ajouter à la main`);
  return `MIT License\n\nCopyright (c) ${p.author ?? `les auteurs de ${p.name}`}${p.homepage ? ` (${p.homepage})` : ""}\n\n${MIT}`;
};
for (const [license, packages] of Object.entries(found)) {
  for (const p of packages.filter((p) => !NOT_SHIPPED.test(p.name))) {
    const file = readdirSync(p.paths[0]).find((f) => /^licen[cs]e/i.test(f));
    if (!file) missing.push(p.name);
    add(`${p.name} ${p.versions.join(", ")}`, license, file ? readFileSync(join(p.paths[0], file), "utf8") : withoutFile(p, license));
  }
}
const apache = readFileSync("tools/apache-2.0.txt", "utf8");
for (const name of ["Ktor (JetBrains)", "Kotlin (JetBrains)", "kotlinx.coroutines, kotlinx.datetime, kotlinx.io, kotlinx.serialization (JetBrains)", "Typesafe Config (Lightbend)"]) add(name, "Apache-2.0", apache);
add("SLF4J API", "MIT", `Copyright (c) 2004-2022 QOS.ch Sarl (Switzerland)
All rights reserved.

Permission is hereby granted, free  of charge, to any person obtaining
a  copy  of this  software  and  associated  documentation files  (the
"Software"), to  deal in  the Software without  restriction, including
without limitation  the rights to  use, copy, modify,  merge, publish,
distribute,  sublicense, and/or sell  copies of  the Software,  and to
permit persons to whom the Software  is furnished to do so, subject to
the following conditions:

The  above  copyright  notice  and  this permission  notice  shall  be
included in all copies or substantial portions of the Software.

THE  SOFTWARE IS  PROVIDED  "AS  IS", WITHOUT  WARRANTY  OF ANY  KIND,
EXPRESS OR  IMPLIED, INCLUDING  BUT NOT LIMITED  TO THE  WARRANTIES OF
MERCHANTABILITY,    FITNESS    FOR    A   PARTICULAR    PURPOSE    AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
OF CONTRACT, TORT OR OTHERWISE,  ARISING FROM, OUT OF OR IN CONNECTION
WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`);

const line = "=".repeat(78);
writeFileSync(out + "bibliotheques.txt", Array.from(groups, ([text, g]) => `${line}\n${g.names.join("\n")}\n(${g.license})\n${line}\n\n${text}\n`).join("\n\n"));
copyFileSync("LICENSE", out + "licence.txt");
copyFileSync("NOTICE.md", out + "mentions.txt");
console.log(`${groups.size} textes ; sans fichier de licence : ${missing.join(", ") || "aucun"}`);
