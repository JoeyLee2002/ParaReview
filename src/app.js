import * as pdfjs from "pdfjs-dist/build/pdf.mjs";
import * as worker from "pdfjs-dist/build/pdf.worker.mjs";
import {
  createIcons,
  BookOpenCheck,
  FolderOpen,
  MessagesSquare,
  Download,
  CircleHelp,
  List,
  Scan,
  Scissors,
  Merge,
  ZoomOut,
  ZoomIn,
  SkipBack,
  Play,
  SkipForward,
  Undo2,
  Flag,
  Check,
  X,
} from "lucide";
import { install } from "./actions.js";
import { sections, linesFrom, band, restore } from "./core.js";
globalThis.pdfjsWorker = worker;
const $ = (id) => document.getElementById(id);
createIcons({
  icons: {
    BookOpenCheck,
    FolderOpen,
    MessagesSquare,
    Download,
    CircleHelp,
    List,
    Scan,
    Scissors,
    Merge,
    ZoomOut,
    ZoomIn,
    SkipBack,
    Play,
    SkipForward,
    Undo2,
    Flag,
    Check,
    X,
  },
});
const labels = ["未审阅", "已确认", "待修改"];
const demo = [
  [
    "A controlled comparison",
    "Two identical sensors were sampled once per minute for 30 minutes. One was shaded; the other was exposed to sunlight.",
    "实验设计",
    "两个相同的传感器每分钟记录一次温度，共三十分钟。一个在遮阴处，另一个接受日照。",
    "实验对比了两种光照条件。请先核对采样间隔、总时长和对照条件。",
  ],
  [
    "Temperature response",
    "The shaded sensor warmed by 2 K. The exposed sensor warmed by 5 K. The difference in temperature rise was 3 K.",
    "温升与温差",
    "遮阴和日照下的温升分别为 2 K 和 5 K，两者相差 3 K。",
    "五减二等于三。这里比较的是温升之差，并非两个传感器的最终温度差。",
  ],
  [
    "Interpretation",
    "These observations prove that sunlight always raises the sensor temperature by 5 K.",
    "结论能否推广？",
    "这些观测证明，日照总会使传感器升温 5 K。",
    "一次实验不能推出所有情形。可以把结论限定在本次三十分钟的观测内。",
  ],
];
let doc,
  pages,
  pdf,
  pos = 0,
  zoom = 1,
  renderID = 0,
  voiceID = 0,
  playing = false,
  msgTimer,
  cache;
const current = () => doc.parts[pos],
  name = (p) => p.ai?.title || p.title;
function say(s) {
  clearTimeout(msgTimer);
  $("notice").textContent = s;
  $("notice").hidden = false;
  msgTimer = setTimeout(() => ($("notice").hidden = true), 4200);
}
function modal(html) {
  $("content").innerHTML =
    html + '<p id="error" role="alert" style="color:#a23d15"></p>';
  if (!$("modal").open) $("modal").showModal();
}
function error(e) {
  console.warn(e);
  if ($("modal").open && $("error")) $("error").textContent = e.message;
  else say(e.message);
}
function button(id, fn) {
  $(id).onclick = async () => {
    try {
      await fn();
    } catch (e) {
      error(e);
    }
  };
}
function el(tag, txt) {
  const x = document.createElement(tag);
  x.textContent = txt;
  return x;
}
function file(accept, fn) {
  const f = $("file");
  f.accept = accept;
  f.value = "";
  f.onchange = async () => {
    if (f.files.length)
      try {
        await fn(f.files[0]);
      } catch (e) {
        error(e);
      }
  };
  f.click();
}
function download(filename, body, type = "application/json") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([body], { type }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
const key = () => "ParaReview1:" + doc.document;
function project() {
  return {
    schema: "parareview/1",
    document: doc.document,
    pos,
    parts: doc.parts.map(({ id, page, start, end, status, note, ai }) => ({
      id,
      page,
      start,
      end,
      status,
      note,
      ai,
    })),
  };
}
function save() {
  try {
    localStorage.setItem(key(), JSON.stringify(project()));
    $("saved").textContent = "已保存在此浏览器 · 可导出项目备份";
  } catch {
    $("saved").textContent = "本地存储不可用，请导出项目备份";
  }
}
function loadProject(data) {
  const parts = restore(data, doc, pages);
  doc.parts = parts;
  pos = Number.isInteger(data.pos) && parts[data.pos] ? data.pos : 0;
}
function init(source, profile, info) {
  stop();
  pdf?.destroy();
  pdf = source;
  cache = null;
  pages = profile;
  doc = info;
  pos = 0;
  try {
    const stored = localStorage.getItem(key());
    if (stored) loadProject(JSON.parse(stored));
  } catch {
    say("未能恢复历史记录，请导入项目备份。");
  }
  $("name").textContent = doc.name;
  $("filter").value = "-1";
  $("search").value = "";
  show(pos);
}
function example() {
  const pp = [null],
    parts = [];
  demo.forEach(([title, text, label, translation, summary], i) => {
    const rows = [
      { top: 25, bottom: 45, text: title },
      { top: 70, bottom: 120, text },
    ];
    pp.push({ rows, height: 180, width: 600 });
    const ai = {
      title: label,
      translation,
      summary,
      links: [],
      issue: "",
      suggestion: "",
      evidence: "",
    };
    if (i === 2) {
      ai.issue = "always 超出了本例的证据范围。";
      ai.suggestion =
        "During this 30-minute trial, the exposed sensor warmed by 5 K.";
    }
    parts.push({ ...band(i + 1, rows, 0, 180), ai });
  });
  init(null, pp, {
    document: "demo-1",
    name: "示例 · Sensor study（虚构数据）",
    parts,
  });
}
async function open(f, whole) {
  if (f.size > 80 * 1024 * 1024)
    throw Error("文件超过 80 MB，请分卷导出 PDF。");
  const bytes = await f.arrayBuffer();
  const fingerprint = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (n) => n.toString(16).padStart(2, "0"),
  ).join("");
  const data = await pdfjs.getDocument({
    data: bytes,
    isEvalSupported: false,
    useSystemFonts: true,
    disableAutoFetch: true,
    enableXfa: false,
    stopAtErrors: false,
  }).promise;
  const pp = [null],
    parts = [];
  for (let i = 1; i <= data.numPages; i++) {
    $("error").textContent = "正在读取 " + i + " / " + data.numPages;
    const page = await data.getPage(i),
      vp = page.getViewport({ scale: 1 });
    const rows = linesFrom((await page.getTextContent()).items, vp);
    pp.push({ rows, height: vp.height, width: vp.width });
    parts.push(...sections(i, rows, vp.height, whole));
  }
  $("modal").close();
  init(data, pp, { document: fingerprint, name: f.name, parts });
}
async function canvasFor(p) {
  const source = pdf;
  if (cache?.page === p.page) return cache.canvas;
  const canvas = document.createElement("canvas"),
    ctx = canvas.getContext("2d");
  if (!source) {
    canvas.width = 1500;
    canvas.height = 450;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 1500, 450);
    ctx.fillStyle = "#152e3a";
    ctx.font = "bold 60px Georgia";
    ctx.fillText(demo[p.page - 1][0], 65, 105);
    ctx.font = "46px Georgia";
    let line = "",
      y = 210;
    for (const w of demo[p.page - 1][1].split(" ")) {
      if (ctx.measureText(line + w).width > 1360) {
        ctx.fillText(line, 65, y);
        y += 66;
        line = "";
      }
      line += w + " ";
    }
    ctx.fillText(line, 65, y);
  } else {
    const meta = pages[p.page],
      page = await source.getPage(p.page);
    const vp = page.getViewport({
      scale: Math.min(3.5, 3400 / Math.max(meta.width, meta.height)),
    });
    canvas.width = Math.ceil(vp.width);
    canvas.height = Math.ceil(vp.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
  }
  if (source === pdf) cache = { page: p.page, canvas };
  return canvas;
}
async function crop(p) {
  const page = await canvasFor(p),
    factor = page.height / pages[p.page].height;
  const c = document.createElement("canvas");
  c.width = page.width;
  c.height = Math.max(1, Math.ceil((p.end - p.start) * factor));
  c.getContext("2d").drawImage(page, 0, -Math.floor(p.start * factor));
  return c;
}
function resize() {
  const v = $("view"),
    r = $("paper");
  v.style.width =
    Math.floor(
      Math.min(
        r.clientWidth - 12,
        ((r.clientHeight - 14) * v.width) / v.height,
      ) * zoom,
    ) + "px";
}
new ResizeObserver(resize).observe($("paper"));
async function paint() {
  const id = ++renderID,
    c = await crop(current());
  if (id !== renderID) return;
  const v = $("view");
  v.width = c.width;
  v.height = c.height;
  v.getContext("2d").drawImage(c, 0, 0);
  resize();
  $("paper").scrollTo(0, 0);
}
function list(scroll = false) {
  const box = $("list"),
    y = box.scrollTop;
  box.replaceChildren();
  const q = $("search").value.trim().toLowerCase(),
    f = +$("filter").value;
  let n = 0;
  for (const [i, p] of doc.parts.entries()) {
    if (p.status) n++;
    if (
      (f === 3 ? !!p.ai : f >= 0 && p.status !== f) ||
      !(name(p) + " " + p.text).toLowerCase().includes(q)
    )
      continue;
    const b = el("button", "");
    b.dataset.state = p.status;
    b.append(
      el("em", String(i + 1).padStart(2, "0")),
      el("span", name(p)),
      el(
        "small",
        "第 " +
          p.page +
          " 页 · " +
          labels[p.status] +
          (p.ai ? "" : " · 缺讲解"),
      ),
    );
    if (i === pos) b.className = "current";
    b.onclick = () => show(i);
    box.append(b);
  }
  if (!box.children.length) box.append(el("p", "没有匹配的段落"));
  box.scrollTop = y;
  if (scroll)
    box.querySelector(".current")?.scrollIntoView({ block: "nearest" });
  $("counter").textContent = n + " / " + doc.parts.length;
  $("done").max = doc.parts.length;
  $("done").value = n;
}
function show(i) {
  if (!doc.parts[i]) return;
  stop();
  pos = i;
  zoom = 1;
  const p = current(),
    a = p.ai;
  document.querySelector("nav").classList.remove("shown");
  $("place").textContent = "第 " + p.page + " 页   /   段落 " + (i + 1);
  $("prev").disabled = !pos;
  $("next").disabled = pos === doc.parts.length - 1;
  $("join").disabled = !pdf || doc.parts[pos + 1]?.page !== p.page;
  $("split").disabled = !pdf;
  $("kind").textContent = !pdf
    ? "示例讲解"
    : a
      ? "AI 讲解 · 待人工复核"
      : "原文提取 · 尚未导入讲解";
  $("title").textContent = a?.title || "第 " + (i + 1) + " 段";
  $("state").textContent = labels[p.status];
  $("summary").textContent =
    a?.summary || p.text || "本区域无可提取文本，请对照 PDF。";
  $("play").disabled = !(a?.summary || p.text);
  $("note").value = p.note;
  $("ok").textContent = i === doc.parts.length - 1 ? "确认本段" : "确认并继续";
  const box = $("review");
  box.replaceChildren();
  for (const [k, label] of [
    ["translation", "译文"],
    ["issue", "需要留意"],
    ["suggestion", "建议改法"],
    ["evidence", "引文依据"],
  ]) {
    if (!a?.[k]) continue;
    const row = el("div", "");
    row.append(el("b", label), a[k]);
    box.append(row);
  }
  for (const s of a?.links || []) {
    const link = el("a", s);
    link.href = s;
    link.target = "_blank";
    link.rel = "noreferrer noopener";
    box.append(link);
  }
  const dois =
    p.text
      .replace(/ *(\.|\/) *(?=\S)/g, "$1")
      .match(/10\.\d{4,9}\/[-._;()/:A-Z0-9]+/gi) || [];
  for (const doi of new Set(dois.map((s) => s.replace(/[.,;]+$/, "")))) {
    const row = el("div", "");
    row.append(el("b", "手动核查 · " + doi));
    for (const [label, url] of [
      ["出版方原文", "https://doi.org/" + doi],
      [
        "Crossref 元数据",
        "https://api.crossref.org/works/" + encodeURIComponent(doi),
      ],
    ]) {
      const link = el("a", label);
      link.href = url;
      link.target = "_blank";
      link.rel = "noreferrer noopener";
      row.append(link);
    }
    box.append(row);
  }
  if (!a)
    box.append(
      el("p", "可直接审阅原文，或通过「我的 AI」导入译文、讲解和引文依据。"),
    );
  const det = el("details", "");
  det.append(el("summary", "提取原文"), p.text);
  box.append(det);
  box.scrollTop = 0;
  $("explain").scrollTop = 0;
  list(true);
  save();
  paint().catch(error);
}
function stop() {
  voiceID++;
  playing = false;
  window.speechSynthesis?.cancel();
  $("play").querySelector("span").textContent = "播放";
}
function play() {
  if (playing) return stop();
  const speech = window.speechSynthesis;
  if (!speech) return say("此浏览器不支持语音。");
  const txt = current().ai?.summary || current().text;
  const lang = /[\u3400-\u9fff]/.test(txt) ? "zh" : "en";
  const v = speech
    .getVoices()
    .find((v) => v.localService && v.lang.toLowerCase().startsWith(lang));
  if (!v) return say("未找到对应的本地语音，请安装中文或英文语音后重试。");
  const token = ++voiceID,
    queue = txt.match(/.{1,125}(?:[。；！？，.!?;]\s*|$)|.{1,125}/gm) || [];
  playing = true;
  $("play").querySelector("span").textContent = "停止";
  function advance() {
    if (voiceID !== token) return;
    if (!queue.length) {
      stop();
      if ($("continuous").checked && pos + 1 < doc.parts.length) {
        show(pos + 1);
        if (!$("play").disabled) play();
      }
      return;
    }
    const u = new SpeechSynthesisUtterance(queue.shift());
    u.voice = v;
    u.lang = v.lang;
    u.rate = +$("rate").value;
    u.onend = advance;
    u.onerror = () => {
      if (token === voiceID) {
        stop();
        say("语音播放失败，检查系统语音包。");
      }
    };
    speech.speak(u);
  }
  advance();
}
window.speechSynthesis?.getVoices();
install({
  $,
  current,
  state: () => ({ doc, pos }),
  button,
  file,
  modal,
  stop,
  show,
  download,
  loadProject,
  project,
  labels,
  crop,
  name,
});
example();
button("open", () => {
  modal(
    '<h2>打开本地论文</h2><p>支持 PDF。Word 稿请先导出 PDF 以保留公式和图件。已审阅的文档优先恢复原有分段。</p><label><input type="checkbox" id="whole">整页模式（双栏、图表或扫描件）</label><div class="bar"><button id="choose" class="main">选择 PDF</button><button id="example">查看示例</button></div>',
  );
  button("choose", () =>
    file(".pdf", async (f) => {
      const choose = $("choose");
      choose.disabled = true;
      try {
        await open(f, $("whole").checked);
      } finally {
        choose.disabled = false;
      }
    }),
  );
  button("example", () => {
    $("modal").close();
    example();
  });
});
button("page", async () => {
  const c = await canvasFor(current());
  modal("<h2>第 " + current().page + " 页</h2>");
  $("content").append(c.cloneNode());
  $("content").lastChild.getContext("2d").drawImage(c, 0, 0);
});
function replace(n, segments) {
  if (
    doc.parts.slice(pos, pos + n).some((p) => p.note || p.ai || p.status) &&
    !confirm("更改分段会移除涉及段落的讲解、状态与批注。继续？")
  )
    return;
  doc.parts.splice(pos, n, ...segments);
  $("modal").close();
  show(pos);
}
button("split", async () => {
  const p = current(),
    c = await crop(p);
  modal("<h2>点击两行之间拆分</h2><p>只改变当前段落的上下边界。</p>");
  $("content").append(c);
  c.onclick = (e) => {
    const rect = c.getBoundingClientRect(),
      at = p.start + ((p.end - p.start) * (e.clientY - rect.top)) / rect.height;
    if (at - p.start < 5 || p.end - at < 5) return;
    replace(1, [
      band(p.page, pages[p.page].rows, p.start, at),
      band(p.page, pages[p.page].rows, at, p.end),
    ]);
  };
});
button("join", () => {
  const p = current();
  replace(2, [
    band(p.page, pages[p.page].rows, p.start, doc.parts[pos + 1].end),
  ]);
});
button("zoomIn", () => {
  zoom = Math.min(8, zoom * 1.3);
  resize();
});
button("zoomOut", () => {
  zoom = Math.max(1, zoom / 1.3);
  resize();
});
button("toc", () => document.querySelector("nav").classList.toggle("shown"));
button("prev", () => show(pos - 1));
button("next", () => show(pos + 1));
button("play", play);
$("note").oninput = () => {
  current().note = $("note").value;
  save();
};
$("search").oninput = $("filter").onchange = () => list();
for (const [id, state] of [
  ["revise", 2],
  ["ok", 1],
  ["undo", 0],
])
  button(id, () => {
    current().status = state;
    show(state === 1 && pos + 1 < doc.parts.length ? pos + 1 : pos);
  });
document.addEventListener("keydown", (e) => {
  if ($("modal").open || e.target.matches("textarea,input,select,button"))
    return;
  if (e.key === "ArrowLeft") show(pos - 1);
  if (e.key === "ArrowRight") show(pos + 1);
  if (e.code === "Space") {
    e.preventDefault();
    play();
  }
});
