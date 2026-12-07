# 交付前验证

## 子代理产出

子代理回报 `completed` 不等于代码已落地。每次回报后按顺序核实：

1. `git -C <worktree> log --oneline -1` —— 无新 commit 即视为未完成
2. `git -C <worktree> status --short` —— 有未提交改动说明它中途停了
3. 跑该 worktree 的测试命令

DeepSeek 4.1 Flash 子代理尤其容易在写完文件后停止而不提交。

## 视觉改动

改 CSS、布局、SVG 后必须截图确认，测试只断言 class 名和文本，不检查实际渲染。

```powershell
Start-Process pnpm.cmd preview --port 4173 --host 127.0.0.1 -WindowStyle Hidden
node scripts/shot.mjs --url "http://127.0.0.1:4173/#node/kubectl" --out shot.png --theme light
```

`--theme` 取 `light` / `dark`，通过 CDP 注入 localStorage 生效。缺省则沿用页面默认主题。

## SVG 选择器

`<g>` 内含 `<defs>` 时，`:first-child` 匹配到的是 `<defs>` 的子元素而非预期节点。
需要选中图形本身时用显式 class，不用 `:first-child` / `:nth-child`。
