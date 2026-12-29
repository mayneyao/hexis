export type Locale = "en" | "zh";

export function localePath(locale: Locale, base = "/") {
  return `${base.replace(/\/$/, "")}/${locale === "zh" ? "zh/" : ""}`;
}

const en = {
  lang: "en",
  ogLocale: "en_US",
  title: "Hexis by Eidos — Custom properties for every file.",
  description:
    "Read, write, and query file metadata with Hexis (formerly xmeta). Folder schemas, built-in SQLite, and native xattr / ADS storage for macOS, Linux, and Windows.",
  skip: "Skip to content",
  nav: {
    home: "Hexis home",
    byEidos: "by Eidos",
    label: "Primary",
    demo: "Demo",
    story: "How it works",
    docs: "Docs",
    switchLabel: "切换到中文",
    switchText: "中文",
  },
  copy: {
    button: "Copy",
    success: "Copied",
    successMessage: "Copied to clipboard",
    failure: "Try again",
    failureMessage: "Could not copy. Select the command and copy it manually.",
  },
  hero: {
    title: ["Custom properties", "for every file."],
    subtitle: "Query your filesystem with SQL.",
    description:
      "Your filesystem is already a database—it just needs the right way in. Stop organizing files with deeply nested folder trees and sprawling filenames.",
    install: "Install Hexis",
    demo: "Try the demo",
  },
  demo: {
    label: "Explore the reef",
    title: "Files are rows. Properties are columns.",
    files: (n: number) => `${n} files`,
    filters: "Filter sample files",
    all: "All files",
    review: "Needs review",
    run: "Try these commands in your terminal",
    help: "Start in a new folder containing notes.md, report.pdf, and counts.csv. The first command replaces the folder’s field definitions. Use hexis schema get . to check for existing fields first.",
    copy: "Copy query command",
  },
  story: {
    label: "Field notes",
    title: "Beyond filenames and folders.",
    question: ["Markdown has frontmatter.", "What about every other file?"],
    note: "A survey of the outer reef",
    intro:
      "Relying on deeply nested folder trees and long filenames makes files that span multiple projects hard to classify. Markdown notes work around this with frontmatter, letting tools like Obsidian Bases filter by properties.",
    answer:
      "But PDFs, CSVs, videos, images, audio files, spreadsheets, and archives have no frontmatter. With Hexis, every format gets the same structured fields—stored natively in the filesystem, separate from file contents.",
  },
  model: {
    label: "Under the surface",
    title: "Metadata lives with your files.",
    details: [
      {
        title: "Native storage",
        text: "Hexis uses extended attributes on macOS and Linux, and NTFS alternate data streams on Windows. File contents stay intact.",
      },
      {
        title: "Built-in SQLite",
        text: "Define fields on a folder. Filter, sort, and group its files without importing them into a database. You can also embed the fs_meta SQLite extension in your app.",
      },
      {
        title: "Moving files?",
        text: "Some tools discard native properties when copying, syncing, or archiving. Check that your tools and destination preserve them.",
      },
    ],
    docs: "SQLite extension",
  },
  agent: {
    label: "Automation",
    title: "For humans, scripts, and AI agents.",
    description:
      "A script can tag a file today. An agent can find it tomorrow using the same properties, even in a new conversation.",
    prompt:
      "Find every file in the Reef project that still needs review, then list the reports and datasets separately.",
    action: "Read the agent guide",
  },
  gui: {
    label: "Eidos Lite",
    title: "Explore your files visually.",
    description:
      "Use Eidos Lite to browse a table or gallery. It shares Hexis’s default namespace,",
    detail:
      ". Add matching fields to your Space to see values written by the CLI. Editing properties in Lite requires Spark.",
    action: "File properties in Eidos Lite",
    href: "https://eidos.space/spark#file-metadata",
  },
  install: {
    title: "Get started in seconds.",
    docs: "Read the CLI guide",
    platforms: "Installation platform",
    commandLabel: (platform: string) => `Install Hexis on ${platform}`,
    copyLabel: (platform: string) => `Copy ${platform} install command`,
  },
  footer: {
    truth: "Files are the source of truth.",
    label: "Footer",
    cliDocs: "CLI reference",
    extensionDocs: "SQLite extension",
    top: "Back to top",
  },
};

const zh: typeof en = {
  lang: "zh-CN",
  ogLocale: "zh_CN",
  title: "Hexis by Eidos — 为每个文件添加自定义属性。",
  description:
    "用 Hexis（原 xmeta）读写文件属性、配置文件夹 schema、运行 SQL 查询。内置 SQLite，适用于 macOS、Linux 和 Windows。",
  skip: "跳转到正文",
  nav: {
    home: "Hexis 首页",
    byEidos: "by Eidos",
    label: "主导航",
    demo: "演示",
    story: "原理",
    docs: "文档",
    switchLabel: "Switch to English",
    switchText: "English",
  },
  copy: {
    button: "复制",
    success: "已复制",
    successMessage: "已复制到剪贴板",
    failure: "重试",
    failureMessage: "复制失败，请选中命令手动复制。",
  },
  hero: {
    title: ["为每个文件", "添加自定义属性。"],
    subtitle: "用 SQL 查询你的文件系统。",
    description:
      "你的文件系统已经是数据库了，只是缺少正确的打开方式——不必再用层层嵌套的目录树和长串文件名来管理文件。",
    install: "安装 Hexis",
    demo: "试试演示",
  },
  demo: {
    label: "探索珊瑚礁",
    title: "文件是行，属性是列。",
    files: (n: number) => `${n} 个文件`,
    filters: "筛选示例文件",
    all: "全部文件",
    review: "待审核",
    run: "在终端里试试这些命令",
    help: "请在存有 notes.md、report.pdf、counts.csv 的新文件夹里运行。第一条命令会替换文件夹原有的字段定义，可先用 hexis schema get . 查看已有字段。",
    copy: "复制查询命令",
  },
  story: {
    label: "调查笔记",
    title: "文件名和文件夹之外。",
    question: ["Markdown 有 Frontmatter，", "那其他格式的文件呢？"],
    note: "外礁调查记录",
    intro:
      "靠层层嵌套的目录树和长串文件名来管理文件，一旦文件横跨多个项目，就非常不容易分类。Markdown 笔记可以在开头写上 Frontmatter，借助 Obsidian Bases 等工具按属性筛选。",
    answer:
      "但 CSV、PDF、视频、图片、音频、电子表格和设计稿等格式并没有这种机制。用 Hexis，任何文件都能拥有统一的结构化字段——属性值直接保存在文件系统里，完全不改动文件内容。",
  },
  model: {
    label: "深入水下",
    title: "元数据就存在文件上。",
    details: [
      {
        title: "原生存储",
        text: "在 macOS 和 Linux 上，Hexis 使用扩展属性。在 Windows 上，它使用 NTFS 备用数据流。文件内容保持原样。",
      },
      {
        title: "内置 SQLite",
        text: "给文件夹定义字段，就能对文件进行筛选、排序和分组，无需先导入数据库。也可以在应用中嵌入 fs_meta SQLite 扩展。",
      },
      {
        title: "准备移动文件？",
        text: "部分工具在复制、同步或压缩时会丢弃原生属性。请先确认所用工具和目标文件系统能保留这些属性。",
      },
    ],
    docs: "了解 SQLite 扩展",
  },
  agent: {
    label: "自动化",
    title: "你、脚本和 AI 助手，共用同一套属性。",
    description: "今天用脚本标记的文件，明天开启新对话，AI 助手依然可以通过这些属性找到它。",
    prompt: "帮我找出 Reef 项目里所有待审核的文件，把报告和数据表分开列出来。",
    action: "阅读 Agent 指南",
  },
  gui: {
    label: "Eidos Lite",
    title: "用表格和画廊浏览文件。",
    description: "Eidos Lite 与 Hexis 共用默认命名空间",
    detail: "。在 Space 中添加对应字段，就能在表格中看到命令行写入的值。编辑属性需要激活 Spark。",
    action: "了解 Eidos Lite 文件属性管理",
    href: "https://eidos.space/zh/spark#file-metadata",
  },
  install: {
    title: "几秒钟就能开始。",
    docs: "阅读命令行指南",
    platforms: "安装平台",
    commandLabel: (platform: string) => `在 ${platform} 上安装 Hexis`,
    copyLabel: (platform: string) => `复制 ${platform} 安装命令`,
  },
  footer: {
    truth: "数据，就在文件上。",
    label: "页脚导航",
    cliDocs: "CLI 参考文档",
    extensionDocs: "SQLite 扩展",
    top: "返回顶部",
  },
};

export const messages = { en, zh };
