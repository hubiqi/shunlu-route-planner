# 顺路 · 配送路线规划与装车单

> 让每一车都顺路，让装车不再靠记忆。

导入安装管理报表（Excel / CSV），按订单体积自动配载、规划最少用车与最优站序，并生成一张「**先送后装**」的配送装车单：**最后送的站最先装、靠车厢内侧；首站最后装、靠车尾门，优先卸货**。

在线使用（GitHub Pages）：<https://hubiqi.github.io/shunlu-route-planner/>

![路线规划](docs/screenshot-plan.jpg)

![先送后装装车单](docs/screenshot-sheet.jpg)

## 核心功能

### 1. 订单导入与订单池

- 支持 `.xlsx / .xls / .csv`，自动识别表头（可容忍标题行、合并单元格），无需调整报表格式。
- 内置字段别名：发货通知单、收货人、收件人电话、省 / 市 / 区 / 街道、详细地址、总体积、总包件数、预约时间、安装时间、安装师傅、安装师傅电话、线路区域、集货点 / 仓库、产品名称、是否加急、备注等。
- 订单池支持搜索、全选 / 清空、逐单勾选；订单明细支持按车辆筛选、分页、编辑（体积、件数、地址等）与删除。
- 同址合并：同一地址的多张订单合并为一个站点，减少重复停靠与重复定位。

### 2. 车辆配载与路线规划

- 车辆容量默认 **8 m³**，可随时调整（快捷 6 / 8 / 10 / 12 m³ 或自定义）；发车时间、每站服务时长、是否返回仓库均可配置。
- 容量约束装箱：**每车体积严格不超过容量**，以最少用车为第一目标，再做站序优化（最近邻 + 2-opt / or-opt）。
- 支持同一集货点多仓库 / 集货点切换。
- **演示模式**：内置 80 单脱敏示例数据（59 站，69.04 m³，8 m³/车 → 9 辆车），使用确定的演示坐标与路网估算，离线即可完整走通流程。
- **高德实算**：导入真实报表或点击「用高德实算本方案」后调用高德 Web 服务，完成地址清洗、地理编码、POI 回退搜索和逐车驾车路线计算；失败的地址可重试或跳过。

### 3. 先送后装装车单

- 装车序号 `1 → N` 即装车顺序：**序号 1 = 最后一站送达，最先装（靠车厢内侧）；序号越大越靠近车尾门，首站最后装、优先卸货**。
- 每张装车单包含：车厢装载示意图（车尾门 → 车头）、按装车序排列的订单明细（送达顺序、收货人 / 电话、地址、订单号 / 产品、件数、体积、预约 / 安装 / 备注）。
- 支持单辆车或全部车辆查看、A4 横向打印（每辆车自动分页，自动缩放以尽量贴合单页）、导出 Excel（`装车单 / 车辆汇总 / 订单明细` 三个工作表）。

### 4. 本机持久化与隐私

- 订单、方案、参数、高德 Key 与坐标缓存（30 天）均保存在浏览器 `localStorage`，刷新不丢。
- 所有计算都在浏览器本地完成，**不上传任何数据到服务器**；仅直接向高德 API 发起地理编码 / 驾车路线请求。
- 公开仓库仅包含**已脱敏**的示例数据（化名、虚拟手机号、去除门牌号、演示坐标），真实报表（`samples/`、`*.xlsx`、`*.csv`）已在 `.gitignore` 中排除，请勿提交真实客户数据。

## 高德 Key 说明

- 默认使用内置测试 Key：`e998310eb24d067f42e251ea6cff499e`（高德开放平台 **Web 服务** 类型）。
- 页面右上角「高德设置」可替换为自己的 Key，并支持「测试连接」、清空定位缓存、清空本机全部数据。
- 注意：本应用通过 JSONP 在浏览器直接调用高德 Web 服务接口（地理编码、POI 搜索、驾车路线），需要的是 **Web 服务 Key**，不是 JS API Key，也无需配置安全密钥。
- 内置 Key 仅用于体验，如遇配额受限请替换为自己的 Key；Key 只保存在本机浏览器。

## 本地开发

环境要求：Node.js ≥ 20，npm。

```bash
cd route-planner
npm install
npm run dev        # http://127.0.0.1:5173/
npm run typecheck  # TypeScript 类型检查
npm test           # 规划算法单元测试（Vitest）
npm run build      # 生产构建，输出到 dist/
npm run preview    # 预览构建产物
```

技术栈：Vite 6 + React 18 + TypeScript、Leaflet（高德栅格底图）、SheetJS `xlsx`（导入导出）、lucide-react 图标。生产构建使用相对路径（`base: './'`），可部署在任意子路径下。

> 说明：`xlsx` 依赖指向 SheetJS 官方 CDN 的 0.20.3 压缩包（`https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`），以兼容部分带 `inlineStr` 扩展的 Excel 报表。

## 示例数据与脱敏

- 示例数据位于 `src/data/sampleData.json`，由 `scripts/build_sample.py` 从本地真实报表生成（仅本地运行，源文件不纳入仓库）。
- 生成时对姓名、电话、门牌号等做了脱敏替换，坐标按街道 / 乡镇中心生成，仅用于离线演示；真实规划请导入自己的报表并使用高德实算。

## 部署（GitHub Pages）

仓库已包含 GitHub Actions 工作流 `.github/workflows/deploy.yml`：推送到 `main` 后自动执行类型检查、单元测试、构建并发布 `dist/` 到 GitHub Pages。

首次部署需在仓库 **Settings → Pages → Build and deployment** 中将 Source 设为 **GitHub Actions**（或通过 API 启用 `build_type=workflow`）。本仓库当前线上地址：

<https://hubiqi.github.io/shunlu-route-planner/>

## 目录结构

```
route-planner/
├─ .github/workflows/deploy.yml   # GitHub Pages 自动部署
├─ docs/                          # README 截图
├─ public/favicon.svg
├─ scripts/build_sample.py        # 本地生成脱敏示例数据（读取 samples/，不提交源文件）
├─ src/
│  ├─ App.tsx                     # 状态编排：导入、规划、定位、标签页、弹窗
│  ├─ components/                 # 界面组件（规划工作区、地图、装车单、订单表、设置等）
│  ├─ data/                       # 脱敏示例数据
│  ├─ lib/
│  │  ├─ importer.ts              # Excel/CSV 表头识别与解析
│  │  ├─ planner.ts               # 配载装箱、站序优化、排程（含单元测试）
│  │  ├─ loading.ts               # 先送后装装车分组
│  │  ├─ amap.ts                  # 高德 Web 服务 JSONP 封装
│  │  ├─ runner.ts                # 批量地理编码 / 驾车路线规划流程
│  │  ├─ export.ts                # 导出 Excel
│  │  └─ storage.ts               # localStorage 持久化与定位缓存
│  ├─ types.ts
│  └─ styles.css
└─ samples/                       # 本地真实报表（已 gitignore，请勿提交）
```
