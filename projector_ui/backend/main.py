"""
胶片幻灯机控制器 - FastAPI 后端
支持手动控制和自动换片功能
"""

import asyncio
from contextlib import asynccontextmanager
from typing import List

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel

from relay_controller import get_relay_controller
from auto_changer import get_auto_changer


# WebSocket 连接管理器
class ConnectionManager:
    def __init__(self):
        self.active_connections: List[WebSocket] = []
    
    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)
    
    def disconnect(self, websocket: WebSocket):
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)
    
    async def broadcast(self, message: dict):
        """广播消息给所有连接"""
        for connection in self.active_connections:
            try:
                await connection.send_json(message)
            except Exception:
                pass


manager = ConnectionManager()


# 生命周期管理
@asynccontextmanager
async def lifespan(app: FastAPI):
    # 启动时
    controller = get_relay_controller()
    auto_changer = get_auto_changer()
    
    # 设置状态更新回调
    async def status_callback(status: dict):
        await manager.broadcast({"type": "status", "data": status})
    
    auto_changer.set_status_callback(status_callback)
    
    print("幻灯机控制器已启动")
    yield
    
    # 关闭时
    await auto_changer.stop()
    controller.cleanup()
    print("幻灯机控制器已关闭")


# 创建 FastAPI 应用
app = FastAPI(
    title="胶片幻灯机控制器",
    description="控制幻灯机的上一张/下一张操作",
    version="1.0.0",
    lifespan=lifespan
)


# 请求模型
class ManualControlRequest(BaseModel):
    action: str  # "prev" 或 "next"


class AutoConfigRequest(BaseModel):
    n: int = None
    interval: float = None


# API 路由

@app.get("/")
async def root():
    """返回前端页面"""
    return FileResponse("../frontend/index.html")


@app.post("/api/manual")
async def manual_control(request: ManualControlRequest):
    """Manual control: previous/next"""
    if request.action not in ("prev", "next"):
        return {"success": False, "error": "Invalid action"}
    
    # Check if auto mode is running
    auto_changer = get_auto_changer()
    if auto_changer.is_running():
        return {"success": False, "error": "Auto mode is running, please stop first"}
    
    controller = get_relay_controller()
    success = await controller.trigger(request.action)
    
    # 广播操作事件
    await manager.broadcast({
        "type": "manual_action",
        "data": {"action": request.action, "success": success}
    })
    
    return {"success": success}


@app.post("/api/auto/start")
async def auto_start():
    """开始自动换片"""
    auto_changer = get_auto_changer()
    await auto_changer.start()
    return {"success": True, "status": auto_changer.get_status()}


@app.post("/api/auto/stop")
async def auto_stop():
    """停止自动换片"""
    auto_changer = get_auto_changer()
    await auto_changer.stop()
    return {"success": True, "status": auto_changer.get_status()}


@app.post("/api/auto/pause")
async def auto_pause():
    """暂停自动换片"""
    auto_changer = get_auto_changer()
    auto_changer.pause()
    return {"success": True, "status": auto_changer.get_status()}


@app.post("/api/auto/resume")
async def auto_resume():
    """恢复自动换片"""
    auto_changer = get_auto_changer()
    auto_changer.resume()
    return {"success": True, "status": auto_changer.get_status()}


@app.post("/api/auto/config")
async def auto_config(request: AutoConfigRequest):
    """配置自动换片参数"""
    auto_changer = get_auto_changer()
    
    if request.n is not None:
        auto_changer.set_n(request.n)
    
    if request.interval is not None:
        auto_changer.set_interval(request.interval)
    
    return {"success": True, "status": auto_changer.get_status()}


@app.get("/api/status")
async def get_status():
    """获取当前状态"""
    auto_changer = get_auto_changer()
    return {"success": True, "status": auto_changer.get_status()}


# WebSocket 端点
@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    """WebSocket 连接，用于实时状态更新"""
    await manager.connect(websocket)
    
    # 发送当前状态
    auto_changer = get_auto_changer()
    await websocket.send_json({
        "type": "status",
        "data": auto_changer.get_status()
    })
    
    try:
        while True:
            # 接收消息（保持连接活跃）
            data = await websocket.receive_json()
            
            # 处理心跳
            if data.get("type") == "ping":
                await websocket.send_json({"type": "pong"})
    
    except WebSocketDisconnect:
        manager.disconnect(websocket)


# 挂载静态文件
app.mount("/static", StaticFiles(directory="../frontend"), name="static")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=8000,
        reload=False  # 生产环境关闭热重载
    )

