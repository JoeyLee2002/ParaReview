import { build } from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
const read = (f) => readFileSync(f, "utf8");
const js = await build({
  entryPoints: ["src/app.js"],
  format: "iife",
  bundle: true,
  write: false,
  target: "es2022",
  minify: true,
  legalComments: "inline",
});
const html = read("src/index.html")
  .replace("/*STYLE*/", () => read("src/app.css"))
  .replace("/*SCRIPT*/", () =>
    js.outputFiles[0].text.replace(/<\/script/gi, "<\\/script"),
  )
  .replace(
    "NOTICES",
    () =>
      read("LICENSE") +
      "\n" +
      ["pdfjs-dist", "lucide", "fflate"]
        .map(
          (p) =>
            p +
            "\n" +
            read("node_modules/" + p + "/LICENSE")
              .replaceAll("&", "&amp;")
              .replaceAll("<", "&lt;"),
        )
        .join("\n"),
  );
mkdirSync("dist", { recursive: true });
writeFileSync("dist/ParaReview.html", html);
