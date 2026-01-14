# 胶片幻灯机控制器

基于树莓派 4B 的胶片幻灯机控制系统，提供 Web UI 界面，支持自动换片和手动遥控功能。

## 功能特性

### 🎛️ 手动遥控
- 上一张 / 下一张 按钮控制
- 触摸友好的大按钮设计
- 实时操作反馈

### 🔄 自动换片
- 自动循环：下一张 N 次 → 上一张 N 次 → 循环
- 可调节参数：
  - N（换片次数）：1-100 次
  - 间隔时间：0.5-60 秒
- 支持暂停/恢复/停止
- 实时状态显示和循环计数

### 📱 界面设计
- 针对 3.5 寸触摸屏优化（480×320）
- 暗色主题，高对比度
- 响应式布局，支持横竖屏

## 硬件连接

| GPIO 引脚 | 继电器通道 | 功能 |
|-----------|-----------|------|
| GPIO 26   | CH1       | 上一张 |
| GPIO 20   | CH2       | 下一张 |
| GPIO 21   | CH3       | 保留 |

## 安装部署

### 1. 安装依赖

```bash
cd projector_ui/backend
pip install -r requirements.txt
```

> 注意：`gpiozero` 需要在树莓派环境下才能正常控制 GPIO。在其他环境会自动使用模拟模式。

### 2. 运行服务

```bash
cd projector_ui/backend
python main.py
```

服务将在 `http://0.0.0.0:8000` 启动。

### 3. 访问界面

在浏览器中打开：
- 本地：`http://localhost:8000`
- 局域网：`http://<树莓派IP>:8000`

## 开机自启动（可选）

使用 systemd 服务实现树莓派开机自动启动。

### 1. 创建服务文件

```bash
sudo nano /etc/systemd/system/projector.service
```

填入以下内容：

```ini
[Unit]
Description=胶片幻灯机控制器
# 等待网络就绪后启动
After=network.target

[Service]
Type=simple
# 运行用户（改成你的用户名）
User=pi
# 项目工作目录
WorkingDirectory=/home/pi/projector_controller/projector_ui/backend
# 启动命令
ExecStart=/usr/bin/python3 main.py
# 崩溃后自动重启
Restart=always
RestartSec=5
# 环境变量
Environment=PYTHONUNBUFFERED=1

[Install]
WantedBy=multi-user.target
```

> **使用虚拟环境？** 如果在 venv 中安装了依赖，需要修改启动命令：
> ```ini
> ExecStart=/home/pi/projector_controller/venv/bin/python main.py
> ```

### 2. 启用并启动服务

```bash
# 重新加载 systemd 配置
sudo systemctl daemon-reload

# 设置开机自启动
sudo systemctl enable projector

# 立即启动服务
sudo systemctl start projector
```

### 3. 常用管理命令

```bash
# 查看服务状态
sudo systemctl status projector

# 查看实时日志
sudo journalctl -u projector -f

# 停止服务
sudo systemctl stop projector

# 重启服务
sudo systemctl restart projector

# 禁用开机自启
sudo systemctl disable projector
```

### 4. 注意事项

- **路径修改**：请根据实际情况修改 `WorkingDirectory` 和 `ExecStart` 中的路径
- **用户权限**：`User=pi` 需要改成你实际使用的用户名
- **GPIO 权限**：确保运行用户有 GPIO 访问权限，如果没有可执行：
  ```bash
  sudo usermod -aG gpio pi
  ```
- **先测试**：建议先手动运行 `python3 main.py` 确保程序正常，再配置 systemd

## 项目结构

```
projector_ui/
├── backend/
│   ├── main.py              # FastAPI 入口
│   ├── relay_controller.py  # GPIO 继电器控制
│   ├── auto_changer.py      # 自动换片逻辑
│   └── requirements.txt     # Python 依赖
├── frontend/
│   ├── index.html           # 页面结构
│   ├── styles.css           # 样式（触摸优化）
│   └── app.js               # 前端逻辑
└── README.md
```

## API 接口

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/` | 获取前端页面 |
| POST | `/api/manual` | 手动控制（body: `{action: "prev"/"next"}`） |
| POST | `/api/auto/start` | 开始自动换片 |
| POST | `/api/auto/stop` | 停止自动换片 |
| POST | `/api/auto/pause` | 暂停自动换片 |
| POST | `/api/auto/resume` | 恢复自动换片 |
| POST | `/api/auto/config` | 配置参数（body: `{n: 10, interval: 3.0}`） |
| GET | `/api/status` | 获取当前状态 |
| WS | `/ws` | WebSocket 实时状态推送 |

## 技术栈

- **后端**: Python 3, FastAPI, gpiozero
- **前端**: HTML5, CSS3, Vanilla JavaScript
- **通信**: REST API + WebSocket

## License

MIT

