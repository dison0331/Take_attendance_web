# 点名考勤系统 (Roll Call System)


[![Node](https://img.shields.io/badge/node-%3E%3D14.0.0-brightgreen.svg)](https://nodejs.org/)

支持指纹采集的智能点名考勤系统，提供手动点名、拍照点名、扫码点名三种方式，集成百度云人脸识别 API。

## ✨ 核心特性

- 🎯 **多重点名方式**: 手动选择、拍照识别、扫码快速进入
- 📸 **人脸识别**: 集成百度云 API，支持人脸注册与识别
- 🔄 **双模式运行**: 本地模式（无需 Node.js）+ 服务器模式
- 🛡️ **智能降级**: 数据库不可用时自动切换文件存储
- ⚡ **轻量原生**: 无前端框架，无 Express，代码简洁高效
- 🔒 **防作弊机制**: 记录 IP 地址和浏览器指纹
- 📱 **响应式设计**: 完美支持移动端访问
- 🚀 **一键部署**: 提供 Linux 自动部署脚本

## 📦 技术栈

**后端**
- Node.js 原生 HTTP 服务器
- MariaDB 数据库 / JSON 文件存储
- 百度云人脸识别 API

**前端**
- HTML5/CSS3/JavaScript (原生 ES6+)
- qrcodejs 1.0.0 (二维码生成)
- html5-qrcode 2.3.8 (二维码扫描)

## 🚀 快速开始

### 方式一：本地模式（推荐快速体验）

无需安装 Node.js，即开即用：

1. 直接双击 `public/admin.html` 打开后台管理
2. 使用默认账号登录: `admin` / `admin123`
3. 创建点名名单并生成二维码
4. 双击 `public/index.html` 进行点名

数据将保存在浏览器 LocalStorage 中。

### 方式二：服务器模式（完整功能）

```bash
# 安装依赖
npm install

# 配置环境变量
cp .env.example .env
# 编辑 .env 文件，配置数据库和人脸识别信息

# 启动服务
npm start
# 或开发模式
npm run dev
```

访问地址：
- 后台管理: http://localhost:3000/admin.html
- 用户点名: http://localhost:3000/index.html

### 方式三：Linux 自动部署

```bash
bash deploy.sh
```

自动完成 Node.js、MariaDB 安装、依赖安装、systemd 服务创建并启动。

## ⚙️ 配置说明

编辑 `.env` 文件：

```env
# MariaDB 连接配置
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_password_here
DB_NAME=dianming

# 服务器端口
PORT=3000

# 百度云人脸识别配置（可选）
BAIDU_APP_ID=your_app_id_here
BAIDU_API_KEY=your_api_key_here
BAIDU_SECRET_KEY=your_secret_key_here
```

**注意**: 
- 数据库连接失败时自动降级为 JSON 文件存储
- 人脸识别配置可选，不影响核心功能

## 📂 项目结构

```
wq/
├── server.js              # 主服务器入口
├── db.js                  # 数据库操作模块
├── face.js                # 人脸识别模块
├── package.json           # 项目配置
├── .env                   # 环境变量
├── deploy.sh              # 自动部署脚本
├── public/                # 前端静态资源
│   ├── index.html        # 用户点名页面
│   ├── admin.html        # 后台管理页面
│   ├── css/
│   │   └── styles.css
│   ├── js/
│   │   ├── index.js      # 用户端逻辑
│   │   ├── admin.js      # 管理端逻辑
│   │   ├── storage.js    # 存储适配层
│   │   ├── fingerprint.js # 浏览器指纹
│   │   └── qrcode.js
│   └── images/
└── docs/                  # 项目文档
    ├── idea.md
    └── 快速使用指南.md
```

## 🔌 API 接口

| 接口路径 | 功能 |
|---------|------|
| `POST /api/login` | 管理员登录 |
| `POST /api/create-list` | 创建点名名单 |
| `GET /api/get-lists` | 获取所有名单 |
| `GET /api/get-list?code=xxx` | 获取名单详情 |
| `POST /api/update-list` | 更新名单 |
| `POST /api/delete-list` | 删除名单 |
| `POST /api/roll-call` | 执行点名 |
| `GET /api/get-records?code=xxx` | 获取点名记录 |
| `POST /api/face-recognition` | 人脸识别 |
| `POST /api/face-register` | 人脸注册 |
| `GET /api/face-status` | 人脸服务状态 |

## 💾 数据库表结构

**lists 表** - 点名名单
- `id`: 主键
- `name`: 名单名称
- `code`: 唯一编号（6-12位数字）
- `created_at`: 创建时间

**members 表** - 成员信息
- `id`: 主键
- `list_id`: 关联名单 ID
- `name`: 成员姓名
- `completed`: 是否已点名
- `timestamp`: 点名时间
- `face_registered`: 是否注册人脸

**records 表** - 点名记录
- `id`: 主键
- `name`: 点名人姓名
- `list_name`: 名单名称
- `code`: 名单编号
- `timestamp`: 点名时间
- `ip`: 客户端 IP
- `fingerprint`: 浏览器指纹

## 📖 使用场景

- 🏫 学校课堂点名
- 🏢 会议签到
- 🎉 活动考勤
- 👥 小型团队管理

## 🛠️ 开发相关

```bash
# 安装依赖
npm install

# 启动开发服务器
npm run dev

# 启动生产服务器
npm start
```

## 📝 更新日志

### v1.1.0
- 添加人脸识别功能
- 优化数据库连接池
- 新增浏览器指纹防作弊
- 改进二维码扫描体验

## 🤝 贡献

欢迎提交 Issue 和 Pull Request！

## 📄 许可证
N/A

## 🙏 致谢

- [百度云人脸识别](https://cloud.baidu.com/product/face)
- [qrcodejs](https://github.com/davidshimjs/qrcodejs)

