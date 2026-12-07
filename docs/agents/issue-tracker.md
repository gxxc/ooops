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

## 关闭 ticket

> 本节是用户额外增加的约定，不属于 `/setup-matt-pocock-skills` 官方模板内容。

`implement-spec` 第 8 步要求按 issue tracker 的方式 resolve 每张票。官方本地模板只把关闭约定写在下面的 Wayfinding 小节，普通 ticket 没有对应动作；triage 五个标签里也没有终态。

关闭一张 ticket：

1. 逐条勾选验收项：`- [ ]` 改为 `- [x]`
2. 把 `Status:` 行改为 `resolved`
3. 在 `## Answer` 下记录落地位置（合入的 commit）

`resolved` 沿用 Wayfinding 小节已有的词，不新增状态。

## Wayfinding

- Map：`.scratch/<effort>/map.md`
- Child ticket：`.scratch/<effort>/issues/NN-<slug>.md`
- Ticket 类型记录为 `Type:`；状态记录为 `Status: claimed` 或 `Status: resolved`
- 依赖关系记录为 `Blocked by: NN, NN`
- 开始处理前设置 `Status: claimed`
- 完成后在 `## Answer` 下记录答案，设置 `Status: resolved`，并将摘要加入 map 的 Decisions-so-far
