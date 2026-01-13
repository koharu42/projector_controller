"""
自动换片模块
实现自动换片的状态机逻辑
"""

import asyncio
from enum import Enum
from dataclasses import dataclass, field
from typing import Callable, Optional, Awaitable
import time

from relay_controller import get_relay_controller


class AutoChangerState(Enum):
    """自动换片器状态"""
    IDLE = "idle"           # 空闲
    FORWARD = "forward"     # 正在向前（下一张）
    BACKWARD = "backward"   # 正在向后（上一张）
    PAUSED = "paused"       # 已暂停


@dataclass
class AutoChangerStatus:
    """自动换片器状态信息"""
    state: AutoChangerState = AutoChangerState.IDLE
    n: int = 60                    # 每个方向的换片次数
    interval: float = 5.0          # 两次换片之间的间隔（秒）
    current_direction: str = ""    # 当前方向 "forward" 或 "backward"
    current_count: int = 0         # 当前方向已完成的次数
    total_cycles: int = 0          # 已完成的完整循环次数
    
    def to_dict(self) -> dict:
        return {
            "state": self.state.value,
            "n": self.n,
            "interval": self.interval,
            "current_direction": self.current_direction,
            "current_count": self.current_count,
            "total_cycles": self.total_cycles,
        }


class AutoChanger:
    """
    自动换片控制器
    
    工作流程：
    1. 向前（下一张）N 次
    2. 向后（上一张）N 次
    3. 循环以上步骤
    
    支持暂停/恢复、调整 N 值和间隔时间
    """
    
    def __init__(self):
        self.status = AutoChangerStatus()
        self._task: Optional[asyncio.Task] = None
        self._pause_event = asyncio.Event()
        self._pause_event.set()  # 初始不暂停
        self._stop_flag = False
        self._status_callback: Optional[Callable[[dict], Awaitable[None]]] = None
    
    def set_status_callback(self, callback: Callable[[dict], Awaitable[None]]):
        """设置状态更新回调函数"""
        self._status_callback = callback
    
    async def _notify_status(self):
        """通知状态更新"""
        if self._status_callback:
            try:
                await self._status_callback(self.status.to_dict())
            except Exception as e:
                print(f"状态通知失败: {e}")
    
    async def _run_cycle(self):
        """运行自动换片循环"""
        controller = get_relay_controller()
        
        while not self._stop_flag:
            # 向前（下一张）N 次
            self.status.current_direction = "forward"
            self.status.current_count = 0
            self.status.state = AutoChangerState.FORWARD
            # 不在此处通知状态，避免显示 0/N，等第一次操作完成后自然通知 1/N
            
            for i in range(self.status.n):
                if self._stop_flag:
                    break
                
                # 检查暂停
                await self._pause_event.wait()
                if self._stop_flag:
                    break
                
                # 执行下一张操作
                await controller.trigger("next")
                self.status.current_count = i + 1
                await self._notify_status()
                
                # 等待间隔（可被中断）
                if i < self.status.n - 1:  # 最后一次不需要等待
                    await self._interruptible_sleep(self.status.interval)
            
            if self._stop_flag:
                break
            
            # 在切换方向前等待间隔时间，让用户能看到 N/N 状态
            await self._interruptible_sleep(self.status.interval)
            
            if self._stop_flag:
                break
            
            # 向后（上一张）N 次
            self.status.current_direction = "backward"
            self.status.current_count = 0
            self.status.state = AutoChangerState.BACKWARD
            # 不在此处通知状态，避免显示 0/N，等第一次操作完成后自然通知 1/N
            
            for i in range(self.status.n):
                if self._stop_flag:
                    break
                
                # 检查暂停
                await self._pause_event.wait()
                if self._stop_flag:
                    break
                
                # 执行上一张操作
                await controller.trigger("prev")
                self.status.current_count = i + 1
                await self._notify_status()
                
                # 等待间隔
                if i < self.status.n - 1:
                    await self._interruptible_sleep(self.status.interval)
            
            if not self._stop_flag:
                self.status.total_cycles += 1
                await self._notify_status()
                
                # 在切换方向前等待间隔时间，让用户能看到 N/N 状态
                await self._interruptible_sleep(self.status.interval)
        
        # 循环结束，恢复空闲状态
        self.status.state = AutoChangerState.IDLE
        self.status.current_direction = ""
        self.status.current_count = 0
        await self._notify_status()
    
    async def _interruptible_sleep(self, seconds: float):
        """可中断的睡眠"""
        end_time = time.time() + seconds
        while time.time() < end_time and not self._stop_flag:
            await asyncio.sleep(0.1)  # 每0.1秒检查一次
            if not self._pause_event.is_set():
                # 如果暂停了，等待恢复
                await self._pause_event.wait()
                # 恢复后重新计算剩余时间
                # 注意：这里选择继续等待剩余时间，也可以选择重新开始计时
    
    async def start(self):
        """开始自动换片"""
        if self._task and not self._task.done():
            return  # 已经在运行
        
        self._stop_flag = False
        self._pause_event.set()
        self.status.total_cycles = 0
        self._task = asyncio.create_task(self._run_cycle())
    
    async def stop(self):
        """停止自动换片"""
        self._stop_flag = True
        self._pause_event.set()  # 确保不会卡在暂停状态
        
        if self._task:
            try:
                await asyncio.wait_for(self._task, timeout=1.0)
            except asyncio.TimeoutError:
                self._task.cancel()
            self._task = None
        
        self.status.state = AutoChangerState.IDLE
        self.status.current_direction = ""
        self.status.current_count = 0
        await self._notify_status()
    
    def pause(self):
        """暂停自动换片"""
        if self.status.state in (AutoChangerState.FORWARD, AutoChangerState.BACKWARD):
            self._pause_event.clear()
            self.status.state = AutoChangerState.PAUSED
            asyncio.create_task(self._notify_status())
    
    def resume(self):
        """恢复自动换片"""
        if self.status.state == AutoChangerState.PAUSED:
            # 恢复到之前的状态
            if self.status.current_direction == "forward":
                self.status.state = AutoChangerState.FORWARD
            else:
                self.status.state = AutoChangerState.BACKWARD
            self._pause_event.set()
            asyncio.create_task(self._notify_status())
    
    def set_n(self, n: int):
        """设置每个方向的换片次数"""
        if n < 1:
            n = 1
        if n > 100:
            n = 100
        self.status.n = n
        asyncio.create_task(self._notify_status())
    
    def set_interval(self, interval: float):
        """设置两次换片之间的间隔（秒）"""
        if interval < 0.5:
            interval = 0.5
        if interval > 60:
            interval = 60
        self.status.interval = interval
        asyncio.create_task(self._notify_status())
    
    def get_status(self) -> dict:
        """获取当前状态"""
        return self.status.to_dict()
    
    def is_running(self) -> bool:
        """检查是否正在运行"""
        return self.status.state != AutoChangerState.IDLE


# 单例
_auto_changer_instance = None


def get_auto_changer() -> AutoChanger:
    """获取自动换片器单例"""
    global _auto_changer_instance
    if _auto_changer_instance is None:
        _auto_changer_instance = AutoChanger()
    return _auto_changer_instance

