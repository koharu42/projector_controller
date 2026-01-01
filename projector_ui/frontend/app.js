/**
 * 幻灯机控制器前端逻辑
 */

class ProjectorController {
    constructor() {
        this.ws = null;
        this.reconnectTimer = null;
        this.currentMode = 'manual';
        this.status = {
            state: 'idle',
            n: 10,
            interval: 3.0,
            current_direction: '',
            current_count: 0,
            total_cycles: 0
        };
        
        this.init();
    }
    
    init() {
        this.bindElements();
        this.bindEvents();
        this.connectWebSocket();
        this.loadInitialStatus();
    }
    
    bindElements() {
        // 连接状态
        this.connectionStatus = document.getElementById('connectionStatus');
        
        // 标签页
        this.tabManual = document.getElementById('tabManual');
        this.tabAuto = document.getElementById('tabAuto');
        this.manualPanel = document.getElementById('manualPanel');
        this.autoPanel = document.getElementById('autoPanel');
        
        // 手动控制
        this.btnPrev = document.getElementById('btnPrev');
        this.btnNext = document.getElementById('btnNext');
        
        // 自动控制 - 状态
        this.stateBadge = document.getElementById('stateBadge');
        this.progressText = document.getElementById('progressText');
        this.cycleCount = document.getElementById('cycleCount');
        
        // 自动控制 - 配置
        this.nValue = document.getElementById('nValue');
        this.intervalValue = document.getElementById('intervalValue');
        this.nMinus = document.getElementById('nMinus');
        this.nPlus = document.getElementById('nPlus');
        this.intervalMinus = document.getElementById('intervalMinus');
        this.intervalPlus = document.getElementById('intervalPlus');
        
        // 自动控制 - 按钮
        this.btnStart = document.getElementById('btnStart');
        this.btnPause = document.getElementById('btnPause');
        this.btnResume = document.getElementById('btnResume');
        this.btnStop = document.getElementById('btnStop');
        
        // Toast
        this.toast = document.getElementById('toast');
    }
    
    bindEvents() {
        // 标签页切换
        this.tabManual.addEventListener('click', () => this.switchMode('manual'));
        this.tabAuto.addEventListener('click', () => this.switchMode('auto'));
        
        // 手动控制
        this.btnPrev.addEventListener('click', () => this.manualControl('prev'));
        this.btnNext.addEventListener('click', () => this.manualControl('next'));
        
        // 添加触摸反馈
        [this.btnPrev, this.btnNext].forEach(btn => {
            btn.addEventListener('touchstart', () => btn.classList.add('pressing'));
            btn.addEventListener('touchend', () => btn.classList.remove('pressing'));
        });
        
        // 自动控制 - 配置
        this.nMinus.addEventListener('click', () => this.adjustConfig('n', -1));
        this.nPlus.addEventListener('click', () => this.adjustConfig('n', 1));
        this.intervalMinus.addEventListener('click', () => this.adjustConfig('interval', -0.5));
        this.intervalPlus.addEventListener('click', () => this.adjustConfig('interval', 0.5));
        
        // 自动控制 - 操作
        this.btnStart.addEventListener('click', () => this.autoControl('start'));
        this.btnPause.addEventListener('click', () => this.autoControl('pause'));
        this.btnResume.addEventListener('click', () => this.autoControl('resume'));
        this.btnStop.addEventListener('click', () => this.autoControl('stop'));
    }
    
    // ========== WebSocket ==========
    
    connectWebSocket() {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${window.location.host}/ws`;
        
        try {
            this.ws = new WebSocket(wsUrl);
            
            this.ws.onopen = () => {
                console.log('WebSocket 已连接');
                this.updateConnectionStatus('connected');
                this.clearReconnectTimer();
            };
            
            this.ws.onclose = () => {
                console.log('WebSocket 已断开');
                this.updateConnectionStatus('disconnected');
                this.scheduleReconnect();
            };
            
            this.ws.onerror = (error) => {
                console.error('WebSocket 错误:', error);
            };
            
            this.ws.onmessage = (event) => {
                try {
                    const message = JSON.parse(event.data);
                    this.handleMessage(message);
                } catch (e) {
                    console.error('消息解析错误:', e);
                }
            };
        } catch (e) {
            console.error('WebSocket 连接失败:', e);
            this.scheduleReconnect();
        }
    }
    
    scheduleReconnect() {
        if (this.reconnectTimer) return;
        this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            this.connectWebSocket();
        }, 3000);
    }
    
    clearReconnectTimer() {
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
    }
    
    updateConnectionStatus(state) {
        this.connectionStatus.className = 'connection-status ' + state;
        const textEl = this.connectionStatus.querySelector('.status-text');
        const texts = {
            'connected': '已连接',
            'disconnected': '已断开',
            'connecting': '连接中...'
        };
        textEl.textContent = texts[state] || state;
    }
    
    handleMessage(message) {
        switch (message.type) {
            case 'status':
                this.updateStatus(message.data);
                break;
            case 'manual_action':
                // 手动操作反馈
                const actionText = message.data.action === 'prev' ? '上一张' : '下一张';
                if (message.data.success) {
                    this.showToast(`${actionText} ✓`, 'success');
                } else {
                    this.showToast(`${actionText} 失败`, 'error');
                }
                break;
            case 'pong':
                // 心跳响应
                break;
        }
    }
    
    // ========== API 调用 ==========
    
    async loadInitialStatus() {
        try {
            const response = await fetch('/api/status');
            const data = await response.json();
            if (data.success) {
                this.updateStatus(data.status);
            }
        } catch (e) {
            console.error('获取状态失败:', e);
        }
    }
    
    async manualControl(action) {
        try {
            const response = await fetch('/api/manual', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action })
            });
            const data = await response.json();
            
            if (!data.success) {
                this.showToast(data.error || '操作失败', 'error');
            }
        } catch (e) {
            console.error('手动控制失败:', e);
            this.showToast('网络错误', 'error');
        }
    }
    
    async autoControl(action) {
        try {
            const response = await fetch(`/api/auto/${action}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' }
            });
            const data = await response.json();
            
            if (data.success) {
                this.updateStatus(data.status);
            } else {
                this.showToast(data.error || '操作失败', 'error');
            }
        } catch (e) {
            console.error('自动控制失败:', e);
            this.showToast('网络错误', 'error');
        }
    }
    
    async adjustConfig(type, delta) {
        let newValue;
        
        if (type === 'n') {
            newValue = Math.max(1, Math.min(100, this.status.n + delta));
            if (newValue === this.status.n) return;
        } else {
            newValue = Math.max(0.5, Math.min(60, this.status.interval + delta));
            newValue = Math.round(newValue * 10) / 10; // 保留一位小数
            if (newValue === this.status.interval) return;
        }
        
        try {
            const body = type === 'n' ? { n: newValue } : { interval: newValue };
            const response = await fetch('/api/auto/config', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body)
            });
            const data = await response.json();
            
            if (data.success) {
                this.updateStatus(data.status);
            }
        } catch (e) {
            console.error('配置调整失败:', e);
        }
    }
    
    // ========== UI 更新 ==========
    
    switchMode(mode) {
        this.currentMode = mode;
        
        // 更新标签页
        this.tabManual.classList.toggle('active', mode === 'manual');
        this.tabAuto.classList.toggle('active', mode === 'auto');
        
        // 更新面板
        this.manualPanel.classList.toggle('active', mode === 'manual');
        this.autoPanel.classList.toggle('active', mode === 'auto');
    }
    
    updateStatus(status) {
        this.status = { ...this.status, ...status };
        
        // 更新配置显示
        this.nValue.textContent = this.status.n;
        this.intervalValue.textContent = this.status.interval.toFixed(1);
        this.cycleCount.textContent = this.status.total_cycles;
        
        // 更新状态徽章
        const stateTexts = {
            'idle': '空闲',
            'forward': '下一张',
            'backward': '上一张',
            'paused': '已暂停'
        };
        this.stateBadge.textContent = stateTexts[this.status.state] || this.status.state;
        this.stateBadge.className = 'status-badge ' + this.status.state;
        
        // 更新进度
        if (this.status.state === 'idle') {
            this.progressText.textContent = '--';
        } else {
            const dir = this.status.current_direction === 'forward' ? '下一张' : '上一张';
            this.progressText.textContent = `${dir}: ${this.status.current_count}/${this.status.n}`;
        }
        
        // 更新按钮显示
        this.updateAutoButtons();
    }
    
    updateAutoButtons() {
        const state = this.status.state;
        
        // 隐藏所有按钮
        this.btnStart.classList.add('hidden');
        this.btnPause.classList.add('hidden');
        this.btnResume.classList.add('hidden');
        this.btnStop.classList.add('hidden');
        
        // 根据状态显示对应按钮
        if (state === 'idle') {
            this.btnStart.classList.remove('hidden');
        } else if (state === 'paused') {
            this.btnResume.classList.remove('hidden');
            this.btnStop.classList.remove('hidden');
        } else {
            // forward 或 backward
            this.btnPause.classList.remove('hidden');
            this.btnStop.classList.remove('hidden');
        }
    }
    
    showToast(message, type = '') {
        this.toast.textContent = message;
        this.toast.className = 'toast ' + type;
        
        // 显示
        requestAnimationFrame(() => {
            this.toast.classList.add('show');
        });
        
        // 2秒后隐藏
        setTimeout(() => {
            this.toast.classList.remove('show');
            setTimeout(() => {
                this.toast.classList.add('hidden');
            }, 300);
        }, 2000);
    }
}

// 启动应用
document.addEventListener('DOMContentLoaded', () => {
    window.app = new ProjectorController();
});

