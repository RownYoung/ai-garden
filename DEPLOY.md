# AI Garden 部署清单

1. 初始化 Vite 项目并安装依赖：`npm create vite@latest . -- --template react && npm install lucide-react`
2. 把你调通的 `App.jsx` 覆盖到 `src/App.jsx`
3. 登录 Wrangler 并创建 D1：`npx wrangler login && npx wrangler d1 create ai-garden-db`
4. 把返回的 `database_id` 填入 `wrangler.toml`
5. 执行建表：`npx wrangler d1 execute ai-garden-db --local --file=./schema.sql` 与远端版
6. 推送 Git 仓库并在 Cloudflare Pages 绑定 `DB` 与 `TOKEN_PEPPER` 后部署
