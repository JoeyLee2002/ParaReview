# ParaReview

Review a paper one passage at a time, with your own AI. The reader runs locally, keeps the original PDF layout and separates AI commentary from human decisions. No account, API key or server required. The interface is in Chinese; review output can be in English or Chinese. [English guide](GUIDE.md)

**[下载单文件应用](https://github.com/JoeyLee2002/ParaReview/releases/latest/download/ParaReview.html)** · [完整工具包](https://github.com/JoeyLee2002/ParaReview/releases/latest/download/ParaReview.zip) · [观看示例视频](https://github.com/JoeyLee2002/ParaReview/releases/latest/download/ParaReview-demo.mp4) · [全部版本](https://github.com/JoeyLee2002/ParaReview/releases)

![ParaReview 示例：原文、逐段中文讲解、人工批注](docs/reader.png)

## 先试一分钟

下载 **ParaReview.html**，用新版 Edge 或 Chrome 打开。普通审阅无需安装 Python 或 Node。不要把 GitHub 的源代码 ZIP 当成发行包。

1. 第一屏就是虚构示例。点左侧第三段，看看单次观测为什么推不出“总是如此”。
2. 点播放听讲解，默认每段结束停止。左、右方向键切换段落，空格播放或停止。需安装系统本地中文或英文语音。
3. 在右侧写批注，选择“待修改”或“确认并继续”。点“导出 → 导出审阅记录”，得到包含原文、AI 建议、状态和个人批注的文本。

## 用自己的 AI 审一篇论文

1. **打开 PDF**。Word 稿先导出为 PDF。自动分段适合单栏论文。剪刀按点击位置拆段，合并按钮接上同页下一段。请先整理分段，再让 AI 处理；重分会改变段号。双栏和扫描件建议第一次打开就选整页模式。
2. **我的 AI**。先选“当前段”或“从本段起 5 段”。选择讲解语言和审阅重点。复制任务或下载 JSON；涉及图表、公式时选“带图包 ZIP”，解压后一起提供 JSON 和对应图片。每个带图包最多 30 段。
3. **交给自己的 AI**。任何能够按要求返回 JSON 的助手均可。若使用支持 skills 的编码助手，也可以使用 [SKILL.md](skills/parareview/SKILL.md)。不需要把 API 密钥交给本工具。

> 请按 review-request.json 中的段号逐段审阅，保持文档指纹和段号不变。翻译与口播分开，指出具体问题并给出可替换的英文写法。核对引用时区分书目信息和原文是否支持论断；没查到请写未核实。按 response_shape 输出 review-response.json，不要附加其他文字。

4. **导入**。在“我的 AI”粘贴回复或选取 JSON，点击“检查并导入”。可只导入部分段落，再选择“前 5 段缺失讲解”继续。不要导入原任务文件。指纹不同、段号失效、格式错误时需让 AI 修正回复。
5. **核查与定稿**。点击原文中识别出的 DOI 对应的出版方或 Crossref 链接，逐条复核。链接识别是启发式，需检查断行和标点。AI 给出的链接不代表已验证。程序不会自动修改论文或替你作出审核决定。
6. **下次继续**。浏览器在本机保存当前文档进度，文件位置、浏览器和隐私模式会影响存储。用“导出 → 保存项目”备份；在其他设备先打开字节一致的原 PDF，再导入项目。项目文件不含原 PDF，但有讲解和批注。

## 制作 MP4 审阅视频（可选，Windows）

使用完整工具包并解压。安装 Python 3.10 或更新版本，以及可供 Windows SAPI 使用的桌面语音。第一次安装依赖需联网。在解压后的目录中打开 PowerShell：

```powershell
python -m pip install -r requirements-video.txt
python render.py
```

第二条命令列出本机可用语音。在应用中选择“导出 → 下载视频素材”。把下载的 ParaReview-video.zip 放入同一目录，**无需解压素材包**：

```powershell
python render.py ParaReview-video.zip
```

生成 1080p MP4、段落章节和 SRT 字幕。语音来自本机，不会调用付费服务。可用 `--voice Huihui` 或 `--voice Zira` 指定已安装的语音，`--output my-review.mp4` 指定新文件名。视频只包含带讲解的片段，最多 150 段、200 MB 图像。长文可按每 50 段分批。每段展示该段整幅原稿；复杂图表建议先拆分。示例可直接生成视频。

## 数据边界

- 应用不自动上传论文。只有用户主动复制或发送任务，外部 AI 才能接触这些内容。点击外部来源会访问相应网站。保密稿件可配合本地模型；请遵守期刊、单位和稿件的保密要求。
- 原文件不被改写。任务包含选中内容及文档哈希，带图包、视频素材、项目和审阅记录可能含敏感内容。不要提交到公共仓库。共享设备可在帮助中清除当前文档记录。
- 支持不超过 80 MB 的非加密 PDF。没有内置 OCR。公式、特殊字体和多栏内容可能提取不完整，需核对原页面。自动分段按页内横向区域处理，不跨页拼接。
- 试用时请先用内置示例。HTML 可直接离线打开，未提供云端同步或内置模型。

## 开发

Node.js 22.20+，在项目根目录执行：

```sh
npm ci
npm test
npm run build
```

输出 dist/ParaReview.html。测试覆盖分段、任务隐私、错稿拒绝、回复校验和项目恢复。主程序采用 MIT 许可证。PDF.js、Lucide 与 fflate 各自的许可随 HTML 提供，视频依赖由用户另行安装。
