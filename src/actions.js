import { zipSync, strToU8 } from "fflate";
import { parseAI, request } from "./core.js";
export function install({
  $,
  current,
  state,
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
}) {
  const json = (x) => JSON.stringify(x, null, 2);
  button("ai", () => {
    stop();
    const { doc, pos } = state();
    modal(
      "<h2>用自己的 AI 审阅</h2><p>默认只导出所选段落的提取文本。图表或公式可用带图包，包含原稿图像。请先确认可以向所选 AI 提供这些内容。两者均不含个人批注。</p>" +
        '<div class="bar"><select id="scope"><option value="one">当前段</option><option value="batch">从本段起 5 段</option><option value="missing">前 5 段缺失讲解</option><option value="all">全文</option></select><select id="lang"><option>简体中文</option><option>English</option><option>繁體中文</option></select><select id="focus"><option>全文逐段审阅</option><option>核对参考文献、论断及来源</option><option>公式、图表和单位</option><option>语法与学术表达</option></select></div>' +
        '<div class="bar"><button id="copy">复制任务</button><button id="send">下载 AI 任务</button><button id="images">带图包 ZIP</button><small id="size"></small></div>' +
        "<p>将任务发给 AI，请它按任务内的格式返回 JSON。可分批导入，确认状态和手写批注不会被改写。</p>" +
        '<textarea id="reply" rows="6" placeholder="在这里粘贴 AI 返回的 JSON"></textarea><div class="bar"><button id="pick">选取回复文件</button><button id="accept" class="main">检查并导入</button></div>',
    );
    const task = () => {
      const parts = {
        one: [current()],
        batch: doc.parts.slice(pos, pos + 5),
        missing: doc.parts.filter((x) => !x.ai).slice(0, 5),
        all: doc.parts,
      }[$("scope").value];
      $("size").textContent =
        parts.length +
        " 段 · " +
        parts.reduce((a, p) => a + p.text.length, 0) +
        " 字符";
      return parts.length
        ? request(doc, parts, $("lang").value, $("focus").value)
        : "";
    };
    const message = () => {
      const s = task();
      if (!s) throw Error("没有符合条件的段落");
      return s;
    };
    $("scope").onchange = task;
    task();
    button("copy", async () => {
      await navigator.clipboard.writeText(message());
      $("copy").textContent = "已复制";
    });
    button("send", () => download("review-request.json", message()));
    button("images", async () => {
      const obj = JSON.parse(message()),
        files = {},
        b = $("images");
      if (obj.sections.length > 30)
        throw Error("带图包限 30 个片段，请选择分批导出。");
      b.disabled = true;
      try {
        for (const s of obj.sections) {
          if (!$("modal").open || !b.isConnected) return;
          const canvas = await crop(doc.parts.find((p) => p.id === s.id));
          const blob = await new Promise((resolve) => canvas.toBlob(resolve));
          s.image = s.id + ".png";
          files[s.image] = new Uint8Array(await blob.arrayBuffer());
        }
        obj.instruction +=
          " Inspect each attached image next to the extracted text, if accessible.";
        files["review-request.json"] = strToU8(json(obj));
        download(
          "review-with-images.zip",
          zipSync(files, { level: 0 }),
          "application/zip",
        );
      } finally {
        b.disabled = false;
      }
    });
    button("pick", () =>
      file(".json,.txt", async (f) => {
        $("reply").value = await f.text();
      }),
    );
    button("accept", () => {
      const updates = parseAI($("reply").value, doc);
      const replace = updates.filter((x) => x.part.ai).length;
      if (replace && !confirm("将替换 " + replace + " 段现有 AI 讲解，继续？"))
        return;
      for (const { part, ai } of updates) part.ai = ai;
      $("modal").close();
      show(doc.parts.indexOf(updates[0].part));
    });
  });
  button("output", () => {
    stop();
    const { doc } = state();
    modal(
      '<h2>项目与交付</h2><p>项目保存分段、讲解、批注与状态。恢复时先打开同一份 PDF，再导入项目。</p><div class="bar"><button id="backup">保存项目</button><button id="restore">导入项目</button><button id="notes" class="main">导出审阅记录</button></div>' +
        "<h3>制作逐段视频</h3><p>将原稿画面和讲解导出为本地素材包，再使用发布包中的 render.py 生成带字幕的 MP4。素材包含原文，请妥善保管。每次最多 150 段。</p>" +
        '<div class="bar"><select id="extent"><option value="all">所有已配讲解的段落</option><option value="part">当前段</option><option value="chunk">当前起 50 段中已配讲解的段落</option></select><button id="movie">下载视频素材</button></div>',
    );
    button("backup", () =>
      download("ParaReview.project.json", json(project())),
    );
    button("restore", () =>
      file(".json", async (f) => {
        const x = JSON.parse(await f.text());
        if (!confirm("恢复项目将替换当前文档的本地记录。继续？")) return;
        loadProject(x);
        $("modal").close();
        show(state().pos);
      }),
    );
    button("notes", () => {
      const body = doc.parts
        .map((p, i) =>
          [
            String(i + 1) + ". " + name(p),
            "第 " + p.page + " 页 · " + labels[p.status] + " · " + p.id,
            "我的批注：" + p.note,
            "原文提取：" + p.text,
            ...(p.ai
              ? [
                  "讲解：" + p.ai.summary,
                  "翻译：" + p.ai.translation,
                  "AI 提示：" + p.ai.issue,
                  "建议：" + p.ai.suggestion,
                  "引文依据（待复核）：" + p.ai.evidence,
                  ...p.ai.links,
                ]
              : []),
          ].join("\n"),
        )
        .join("\n\n");
      download(
        "ParaReview.txt",
        "\ufeff" + doc.name + "\n" + doc.document + "\n\n" + body,
        "text/plain",
      );
    });
    button("movie", async () => {
      const pool =
        $("extent").value === "all"
          ? doc.parts
          : $("extent").value === "part"
            ? [current()]
            : doc.parts.slice(state().pos, state().pos + 50);
      const use = pool.filter((p) => p.ai);
      if (!use.length || use.length > 150)
        throw Error("请先导入讲解，或选择较小的范围。");
      if (
        pool.length > use.length &&
        !confirm(
          "将跳过 " + (pool.length - use.length) + " 段没有讲解的内容，继续？",
        )
      )
        return;
      const files = {},
        items = [],
        m = $("movie");
      m.disabled = true;
      let bytes = 0;
      try {
        for (const p of use) {
          if (!$("modal").open || !m.isConnected) return;
          m.textContent = "准备中 " + (items.length + 1) + " / " + use.length;
          const c = await crop(p),
            blob = await new Promise((resolve) => c.toBlob(resolve));
          bytes += blob.size;
          if (bytes > 200e6) throw Error("图像超过 200 MB，请缩小导出范围。");
          files[items.length + ".png"] = new Uint8Array(
            await blob.arrayBuffer(),
          );
          items.push({
            page: p.page,
            index: doc.parts.indexOf(p) + 1,
            title: name(p),
            summary: p.ai.summary,
          });
        }
        files["video.json"] = strToU8(
          json({ schema: "parareview-video/1", items }),
        );
        download(
          "ParaReview-video.zip",
          zipSync(files, { level: 0 }),
          "application/zip",
        );
      } finally {
        m.disabled = false;
        m.textContent = "下载视频素材";
      }
    });
  });
  button("help", () => {
    modal(
      '<h2>ParaReview 1.0</h2><p>① 打开 PDF，检查自动分段。剪刀按点击位置拆开段落，合并按钮把同页下一段接到当前段。复杂排版可用整页模式。扫描件不自带 OCR。</p><p>② 打开「我的 AI」，将任务交给你选择的 AI，导入 JSON 回复。核对来源后再判断是否采纳。程序不会代你发送论文，也不把 AI 结论视为已验证。</p><p>③ 播放使用系统本地语音。默认每段停止，方向键切换段落。写下批注后可标记待修改或确认。建议定期导出项目。</p><p>④ 浏览器保存的内容可能含论文信息。在共享电脑上请清除本地记录。清除后当前窗口回到示例。</p><button id="clear">清除此文档的本地记录</button><details><summary>第三方许可</summary></details>',
    );
    $("content")
      .querySelector("details")
      .append($("licenses").content.cloneNode(true));
    button("clear", () => {
      if (confirm("清除当前文档的本地记录并重新载入？")) {
        localStorage.removeItem("ParaReview1:" + state().doc.document);
        location.reload();
      }
    });
  });
}
