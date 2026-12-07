# 06: 记录任务视角决策与新增术语

**What to build:** 把本轮两个硬逆转且有取舍的决策沉淀为文档：模式重定义为任务视角（ADR-0007），以及新增两个术语词条。

**Blocked by:** 03, 05

**Status:** resolved

- [x] 新增 `docs/adr/0007-task-lens-not-edge-type-filter.md`：记录模式重定义的取舍与被否方案（保留为纯边类型过滤器则与"模式"一词不相称，建议合并为单一"边类型"开关）
- [x] ADR-0007 的 Consequences 写明「阶段节点不上图」是 ADR-0004「固定架构图只放组件」的推论，不单独立 ADR
- [x] `GLOSSARY.md` 新增 **任务视角（Task Lens）**：模式即当前学习任务的视角，同时决定图上高亮、侧栏内容与专题默认视图；_Avoid_: 边类型过滤器、视图模式、筛选器
- [x] `GLOSSARY.md` 新增 **阶段节点（Stage Node）**：代表 API 对象或调度阶段、不占架构图卡片的图谱节点，在触发工作流时于侧栏列出；_Avoid_: 虚拟节点、隐藏节点、次要节点
- [x] 词条不含实现细节（字段名、组件名、文件路径）

## Answer

- `docs/adr/0007-task-lens-not-edge-type-filter.md`：任务视角 ADR，含被否方案与阶段节点归属说明
- `GLOSSARY.md`：新增「阶段节点（Stage Node）」（紧跟图谱节点）与「任务视角（Task Lens）」（紧跟三视图）
