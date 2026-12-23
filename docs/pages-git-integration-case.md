# 案例：Cloudflare Pages + D1 搭建 Agent 可写入的笔记花园

> 一次完整落地记录：从裸仓库到「Agent 通过 API 写入、push 自动构建」的全链路。
> 线上地址：https://ai-garden-site.pages.dev

## 1. 背景与目标

把零散的笔记、Demo 收拢成一个可持续生长的站点，并让 AI Agent 能直接写内容，而不是人工编辑文件再发布。

目标拆解：

| 目标 | 验收方式 |
| --- | --- |
| 前端能展示条目列表 | 打开首页能看到卡片、计数、标签 |
| Agent 可写入 | `POST /api/v1/items` 返回 `201`，首页立即出现 |
| 鉴权可控 | 错误 token 返回 `401`；token 可吊销、可过期 |
| 防重复提交 | 同一 `Idempotency-Key` 重放返回 `deduplicated: true` |
| 更新可追溯 | 同 slug 重复写入 `version + 1`，`updated_at` 变化 |
| push 即发布 | GitHub push 后 Cloudflare 自动构建部署 |

## 2. 技术选型

- **前端**：Vite + React 19，单页，`fetch('/api/v1/items')` 拉数据
- **接口**：Cloudflare Pages Functions（`functions/api/v1/items.js`，`onRequestGet` / `onRequestPost`）
- **存储**：Cloudflare D1（SQLite），三张表 `items` / `api_tokens` / `ingest_logs`
- **鉴权**：`Authorization: Bearer <token>`，服务端只存 `sha256(token + ":" + pepper)`
- **密钥**：`TOKEN_PEPPER` 存 Pages Secret，本地放 `.dev.vars`（已 gitignore）
- **部署**：Pages Git 集成，push `main` 自动构建

## 3. 实施步骤

### 3.1 数据层

```bash
npx wrangler login
npx wrangler d1 create ai-garden-db          # 得到 database_id，写入 wrangler.toml
npx wrangler d1 execute ai-garden-db --local  --file=./schema.sql
npx wrangler d1 execute ai-garden-db --remote --file=./schema.sql
```

`wrangler.toml` 关键项：

```toml
name = "ai-garden"
pages_build_output_dir = "dist"
compatibility_date = "2026-12-17"
compatibility_flags = ["nodejs_compat"]

[[d1_databases]]
binding = "DB"
database_name = "ai-garden-db"
database_id = "cea229f0-..."
```

### 3.2 Token 签发

```bash
RAW_TOKEN="ag_live_..."
PEPPER=$(openssl rand -hex 32)
HASH=$(printf "%s" "${RAW_TOKEN}:${PEPPER}" | shasum -a 256 | awk '{print $1}')
# 插入 api_tokens(token_hash=HASH)，并把 PEPPER 写入 .dev.vars / Pages Secret
```

要点：**pepper 一旦更换，所有 hash 失效**。签发时用的 pepper 必须与运行环境一致。

### 3.3 本地联调

```bash
npx wrangler pages dev --port 8788
```

验证矩阵（本地）：首次写入 `201`、同 slug 再写 `200` 且 `version=2`、同幂等键重放 `deduplicated: true`、错误 token `401`。

### 3.4 前端

`src/App.jsx` 的核心只有一段拉取逻辑，失败时降级到本地数据：

```jsx
useEffect(() => {
  fetch('/api/v1/items')
    .then((res) => (res.ok ? res.json() : Promise.reject(res.status)))
    .then((data) => {
      if (Array.isArray(data.items)) setItems(data.items)
    })
    .catch(() => setFailed(true))
}, [])
```

界面结构：品牌头 + 条目计数 → 类型筛选（全部/笔记/示例）+ 搜索 + 刷新 → 卡片网格（类型徽标、标题、摘要、标签、`agent_name · 更新时间`、演示/源码链接）→ 加载骨架屏 / 空状态 / 接口异常提示条。

### 3.5 从直传到 Git 集成

一开始用 `wrangler pages deploy dist` 直传部署，功能可用但 push 不会触发构建。切换过程：

1. Dashboard → Workers & Pages → **Create application** → Pages → *Import an existing Git repository*
2. Connect GitHub → OAuth 授权 → 安装 GitHub App，仓库范围选 **Only select repositories → ai-garden**
3. 项目名不能与已有项目重名（`ai-garden` 已占用，改用 `ai-garden-site`）
4. Framework preset 选 `React (Vite)`，自动带出 `npm run build` + `dist`
5. Save and Deploy → 补 `TOKEN_PEPPER` Secret → **Retry deployment**
6. 确认直传项目不再需要后，删除旧项目

## 4. 踩坑与解决

| 现象 | 根因 | 处理 |
| --- | --- | --- |
| 部署报 `No such module "node:stream"` | 缺少 Node 兼容层 | `wrangler.toml` 补 `compatibility_date` + `nodejs_compat` |
| 线上 `POST` 恒为 `401` | 首次构建时 Secret 尚不存在，部署未包含 `TOKEN_PEPPER` | 配好 Secret 后 Retry deployment |
| `lucide-react` 导入 `Github` 构建失败 | v1 移除了品牌图标 | 换成 `SquareCode` |
| 部署后浏览器仍是旧模板 | 本地缓存 | 加缓存旁路参数重新验证 |
| 部署页正确但计数为 0 | 该次写入落在本地 D1（`.wrangler/state`） | 明确区分 `--local` 与远端执行 |
| 偶发 `522` | 本地代理/VPN 导致连接异常 | 重试即可，与服务端无关 |
| 项目名重复报错 | `ai-garden` 已被直传项目占用 | 新项目命名 `ai-garden-site` |

## 5. 最终结果

- 线上：https://ai-garden-site.pages.dev
- 数据：远端 D1 `items` 已写入多条，含 `prod-deploy-check`、`mac-deploy-check`、`git-connect-check`
- 接口：`GET` → `200`，`POST` → `201`，`api_tokens.last_used_at` 随调用更新
- 发布方式：push `main` → 自动构建 → 部署（已验证空提交 `e8e9689` 触发部署 `f2dde69f`）

## 6. 可复用清单

- [ ] `schema.sql` 建表，`items.slug` 唯一 + `version` 自增
- [ ] token 只存 `sha256(token:pepper)`，pepper 走 Secret
- [ ] `Idempotency-Key` + `ingest_logs` 防重复
- [ ] `meta.demo_url` / `meta.repo_url` 仅允许 http/https
- [ ] 前端接口失败必须降级，不能白屏
- [ ] Pages 用 Git 集成，Secret 配好后必须重新部署

## 7. 后续可做

- token 轮换：`ag_live_...` 是弱口令，建议换成随机串并按同法重算
- 管理端：条目归档（`status=draft`）、删除、编辑
- 写入审计：`ingest_logs` 增加 IP、UA、失败原因
- 性能：列表分页与 `updated_at` 索引
