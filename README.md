# ooops

用于学习 Kubernetes 的项目，覆盖 Pod 生命周期、CKA 考试题和常见生产运维流程。

所有流程图与结论均对照 Kubernetes 官方文档与源码逐条核对（Kubernetes v1.37.0、containerd v2.4.3、runc v1.6.0，文档覆盖 v1.35–v1.37）。

## 示例：kubectl 提交 Pod 到容器启动的时序图

![kubectl 提交 Pod 到容器启动](docs/assets/start-pod-sequence.png)


## 流程文字版

每条流程的完整文字版——场景边界、参与组件、逐步动作、失败表现与日志位置——以 Markdown 存放在 `docs/research/` 下，例如 `docs/research/start-pod.md`。工作台里的时序图数据由这些文档转写而来。

## 目录

- **文字版文档**：`docs/research/`，如 `docs/research/start-pod.md`；CKA 考题梳理在 `docs/research/cka/`
- **固定架构图**：布局、卡片与连线定义在 `src/ui/architectureLayout.ts`，渲染入口在 `src/ui/Workbench.tsx`
- **时序图 / 进程边界 / 状态图**：
  - 数据：`src/content/workflows/start-pod-sequence.ts`（三张图），点击后的步骤详情在 `src/content/workflows/start-pod.ts`
  - 渲染与布局：`src/ui/sequence/SequenceDiagram.tsx`、`src/ui/sequence/StateDiagram.tsx`
- **专题文档**：`src/content/<topic>/mechanism.mdx`、`operations.mdx`、`cka.mdx`

