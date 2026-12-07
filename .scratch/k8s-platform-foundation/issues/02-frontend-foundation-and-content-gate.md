# 02: 前端工程底座与知识库契约校验门禁

**What to build:** 初始化 Vite + React + TypeScript + Tailwind CSS + MDX 纯静态 SPA 工程骨架（含暗/亮 Precision Control-Plane 主题切换与顶栏结构），并建立图谱与专题数据的 TypeScript Schema、英文事实源路径校验器、静态检索索引生成器与 Vitest 契约测试门禁。

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] 初始化 `package.json`（pnpm）、Vite + React + TS + Tailwind CSS + MDX、Vitest 与构建脚本，确保 `pnpm build` 产出纯静态产物
- [x] 定义「能力域」「图谱节点」「专题」（含固定「三视图」与 2–3 道情景自测）「版本差异标牌」「英文事实源」参考元数据及「工作流」的强类型 Schema
- [x] 实现构建前/测试期内容与图谱契约校验器（边引用完整、无孤立节点、节点绑定有效专题、英文事实源路径格式合法）与静态检索索引生成脚本，并通过 Vitest 自动化测试
- [x] 实现暗/亮双主题切换与统一顶栏导航壳（工作台入口、`学习模式`/`故障排查模式`/`CKA 冲刺模式` 切换、预留 `Ctrl/Cmd + K` 与状态导入/导出入口）

## Answer

合入 commit：`583fc09`（main，2026-12-07）
