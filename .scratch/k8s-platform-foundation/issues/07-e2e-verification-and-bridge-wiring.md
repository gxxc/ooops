# 07: 前端专题终端接入终端桥接（WebSocket + 命令记录）与端到端冒烟验证

**What to build:** 将「专题终端」前端与本地 Go「终端桥接」（Issue 01）打通：桥接在线时通过 WebSocket + 启动一次性 Token 建立真实交互式 shell（支持主机切换、断线重连提示、xterm/TTY 交互），离线时自动退化为模拟应答；并将执行过的命令原样自动写入「命令记录」支持 JSON 导出；最后补齐核心用户旅程的端到端冒烟测试。

**Blocked by:** 01-terminal-ssh-bridge, 04-topic-triview-and-local-state, 06-benchmark-domain-workload-scheduling-topics

**Status:** ready-for-human

- [x] 「专题终端」探测本地「终端桥接」健康状态（如 `127.0.0.1:8787`），提供 Token 输入/连接、主机清单选择与在线/模拟状态明确标识
- [x] 桥接已连接时通过 WebSocket 实时收发 PTY/shell 流（支持 `Ctrl+C`、`resize`、多主机切换与断线提示）；未连接时无报错退化为模拟终端
- [x] 真实与模拟终端执行的命令均写入本地「命令记录」（命令文本、时间戳、所属专题），随 `localStorage` 与 JSON 导入/导出持久化（命令原样保存，便于回放；导出文件请自行保管）
- [x] 关键用户旅程（工作台切换模式/工作流 → 打开专题三视图 → 模拟器推演 → 专题终端降级与桥接协议 Mock 测试）全部通过自动化测试
