Status: resolved
Type: implementation
Spec: `.scratch/k8s-platform-foundation/spec.md`（ADR-0005 记录了终端在专题页的位置）
Blocked by: None (can start immediately; Go module lives in bridge/ independent of frontend)

# 专题终端接真实 K8s 集群（SSH 桥接）

## Context

原型阶段（`.scratch/k8s-platform-foundation/prototype/`，分支 `proto/ui-surfaces`）的专题页终端是纯前端模拟：命令由 `js/topic.js` 里的 `runCmd` 在浏览器内应答，不接触任何集群。

用户希望一边看左侧专题正文与题目，一边在右侧终端真正上手操作，因此终端需要执行真实 `kubectl`。

## Decision recorded（2026-12-07）

- 连接方式：**SSH**，不是浏览器直连 apiserver、也不是 WebSocket 代理到 apiserver。
- 目标既可能是**本机 VMware 虚拟机**，也可能是**远程服务器**，实现必须两者都支持，不写死某一台机器。
- 本轮**只记录，不实现**。原型继续使用模拟应答。

## Open questions（需要用户补充后才能进入 ready-for-agent）

1. 凭据形态：密码、SSH key，还是两者都要？密钥是否允许由本地服务读取 `~/.ssh`？
2. 是否允许本地起一个常驻桥接进程（例如 `127.0.0.1:8xxx`）持有 SSH 会话，浏览器只连这个本地端口？
3. 命令执行范围：只允许 `kubectl` / `crictl` / `journalctl` 等只读与常规运维命令，还是允许任意 shell？
4. 是否需要把每条执行过的命令写入学习记录（与专题、CKA 清单勾选关联）？
5. 目标主机清单如何配置：写进 `localStorage`、独立配置文件，还是启动参数？
6. 远程服务器是否需要跳板机 / 端口转发 / 非 22 端口？

## Notes

- 本机现状（2026-12-07）：`kubectl` 未安装，`~/.kube/config` 不存在；`D:\ai-work\home\k8s-lab\tools\remote.ps1` 用 `SSH_ASKPASS` + 密码方式连 `root@<ip>`；`11.0.1.11/.12/.13` 当前 ping 不通（VM 可能未开机）。
- 记忆中的环境约束：本机禁止运行任何 WSL 相关命令（会导致 VMware 宿主机崩溃），桥接实现不得依赖 WSL。
- 纯静态 SPA 约束（ADR-0001）与「真实集群执行」冲突：本条属于规格范围外的本地工具，需要单独决定它是否属于本仓库，还是作为仓外本地 helper 存在。

## Answer

已于 2026-12-07 与用户确认全部 6 项决策（并记录于 ADR-0006 与 `GLOSSARY.md`）：

1. **桥接进程与技术栈**：采用 **Go 单二进制**「终端桥接」守护进程，默认监听 `127.0.0.1:8787`，启动时生成一次性鉴权 Token 并校验请求 Origin，内存/CPU 极低，适配与 k3s/Minikube 共置于 4c4g 云主机。
2. **凭据形态**：同时支持 **SSH 私钥（允许读取 `~/.ssh`）和密码** 认证。
3. **命令执行范围**：开放**完整交互式 shell**（支持 `kubectl`、`crictl`、`journalctl`、管道、文本编辑等）。
4. **命令记录联动**：将执行过的命令文本、时间戳与关联「专题」写入本地学习状态「命令记录」（不含凭据），支持 JSON 导出。
5. **主机清单与拓扑**：主机清单存储在**独立本地配置文件**（如 `~/.ooops/hosts.yaml` 或桥接同目录配置），支持多主机切换、**自定义端口**及 **`~/.ssh/config` ProxyJump 跳板机**。
6. **跨端支持与降级**：同时支持本机 VMware 虚拟机与远程服务器，不依赖 WSL；未启动「终端桥接」时，「专题终端」自动退化为客户端模拟应答。

合入 commit：`cca4b5c`（main，2026-12-07）
