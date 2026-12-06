# Issue tracker：本地 Markdown

本项目的 issue 与 spec 作为 Markdown 文件保存在 `.scratch/`。

## 约定

- 每个功能使用一个目录：`.scratch/<feature-slug>/`
- 规格文件：`.scratch/<feature-slug>/spec.md`
- Implementation issue：`.scratch/<feature-slug>/issues/<NN>-<slug>.md`
- Issue 从 `01` 开始编号，每个 issue 单独一个文件
- Triage 状态写在 issue 文件顶部附近的 `Status:` 行
- 评论和讨论追加到 `## Comments` 标题下

## 常见操作

- 技能要求“发布到 issue tracker”时，在 `.scratch/<feature-slug>/` 下创建文件。
- 技能要求“获取 ticket”时，读取指定文件；用户通常会直接提供路径或编号。

## Wayfinding

- Map：`.scratch/<effort>/map.md`
- Child ticket：`.scratch/<effort>/issues/NN-<slug>.md`
- Ticket 类型记录为 `Type:`；状态记录为 `Status: claimed` 或 `Status: resolved`
- 依赖关系记录为 `Blocked by: NN, NN`
- 开始处理前设置 `Status: claimed`
- 完成后在 `## Answer` 下记录答案，设置 `Status: resolved`，并将摘要加入 map 的 Decisions-so-far
