## Agent skills

### Issue tracker

Issue 与 spec 使用 `.scratch/<feature-slug>/` 下的本地 Markdown 管理。见 `docs/agents/issue-tracker.md`。

### Triage labels

使用默认 triage 角色名：`needs-triage`、`needs-info`、`ready-for-agent`、`ready-for-human`、`wontfix`。见 `docs/agents/triage-labels.md`。

### Domain docs

采用 single-context：根目录 `GLOSSARY.md` 与 `docs/adr/`。见 `docs/agents/domain.md`。

### 交付前验证

派发子代理后、改 CSS 或 SVG 后。见 `docs/agents/verification.md`。

### 图表（diagram-design）

- `sequence` 预算放宽：lifeline ≤ 7、消息 ≤ 20，`min-width` = viewBox 宽度，中文标签 ≥ 12px。
- 其余图型按 skill 默认预算，超限仍拆图。
