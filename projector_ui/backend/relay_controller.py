"""
继电器控制模块
封装 GPIO 操作，提供简洁的继电器控制接口
"""

import asyncio
from typing import Literal

# 尝试导入 gpiozero，如果不可用则使用模拟模式
try:
    from gpiozero import OutputDevice
    GPIO_AVAILABLE = True
except ImportError:
    GPIO_AVAILABLE = False
    print("警告: gpiozero 不可用，使用模拟模式")


class MockOutputDevice:
    """模拟 GPIO 设备，用于非树莓派环境测试"""
    
    def __init__(self, pin: int):
        self.pin = pin
        self._value = False
    
    def on(self):
        self._value = True
        print(f"[模拟] GPIO {self.pin} -> ON")
    
    def off(self):
        self._value = False
        print(f"[模拟] GPIO {self.pin} -> OFF")
    
    @property
    def value(self):
        return self._value


class RelayController:
    """
    继电器控制器
    
    CH1 (GPIO 26) -> 上一张
    CH2 (GPIO 20) -> 下一张
    CH3 (GPIO 21) -> 保留
    
    注意：继电器模块为低电平触发（Low Level Trigger）
    - GPIO 低电平 -> 继电器接通
    - GPIO 高电平 -> 继电器断开
    使用 active_high=False 来反转逻辑，使 on() 表示接通，off() 表示断开
    """
    
    # GPIO 引脚定义
    PIN_PREV = 26  # CH1 - 上一张
    PIN_NEXT = 20  # CH2 - 下一张
    PIN_CH3 = 21   # CH3 - 保留
    
    def __init__(self):
        """初始化继电器控制器"""
        if GPIO_AVAILABLE:
            # active_high=False: 低电平触发，on()输出低电平，off()输出高电平
            # initial_value=False: 初始为断开状态（输出高电平）
            self.relay_prev = OutputDevice(self.PIN_PREV, active_high=False, initial_value=False)
            self.relay_next = OutputDevice(self.PIN_NEXT, active_high=False, initial_value=False)
            self.relay_ch3 = OutputDevice(self.PIN_CH3, active_high=False, initial_value=False)
        else:
            self.relay_prev = MockOutputDevice(self.PIN_PREV)
            self.relay_next = MockOutputDevice(self.PIN_NEXT)
            self.relay_ch3 = MockOutputDevice(self.PIN_CH3)
            # 模拟模式下确保初始状态为关闭
            self.relay_prev.off()
            self.relay_next.off()
            self.relay_ch3.off()
        
        print(f"继电器控制器初始化完成 (GPIO模式: {GPIO_AVAILABLE}, 低电平触发)")
    
    async def trigger(
        self, 
        action: Literal["prev", "next"], 
        duration: float = 0.2
    ) -> bool:
        """
        触发一次继电器操作（通+断）
        
        Args:
            action: "prev" 上一张 或 "next" 下一张
            duration: 通电持续时间（秒），默认0.2秒，需<0.25秒
        
        Returns:
            bool: 操作是否成功
        """
        if duration >= 0.25:
            duration = 0.2  # 强制限制在0.25秒以内
        
        relay = self.relay_prev if action == "prev" else self.relay_next
        
        try:
            relay.on()
            await asyncio.sleep(duration)
            relay.off()
            return True
        except Exception as e:
            print(f"继电器操作失败: {e}")
            relay.off()  # 确保关闭
            return False
    
    def trigger_sync(
        self, 
        action: Literal["prev", "next"], 
        duration: float = 0.2
    ) -> bool:
        """
        同步版本的触发操作
        """
        import time
        
        if duration >= 0.25:
            duration = 0.2
        
        relay = self.relay_prev if action == "prev" else self.relay_next
        
        try:
            relay.on()
            time.sleep(duration)
            relay.off()
            return True
        except Exception as e:
            print(f"继电器操作失败: {e}")
            relay.off()
            return False
    
    def cleanup(self):
        """清理 GPIO 资源"""
        self.relay_prev.off()
        self.relay_next.off()
        self.relay_ch3.off()
        print("继电器控制器已清理")


# 单例模式
_controller_instance = None


def get_relay_controller() -> RelayController:
    """获取继电器控制器单例"""
    global _controller_instance
    if _controller_instance is None:
        _controller_instance = RelayController()
    return _controller_instance

