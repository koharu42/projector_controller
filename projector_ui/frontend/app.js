/**
 * Slide Projector Controller Frontend Logic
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
        // Connection status
        this.connectionStatus = document.getElementById('connectionStatus');
        
        // Tabs
        this.tabManual = document.getElementById('tabManual');
        this.tabAuto = document.getElementById('tabAuto');
        this.manualPanel = document.getElementById('manualPanel');
        this.autoPanel = document.getElementById('autoPanel');
        
        // Manual control
        this.btnPrev = document.getElementById('btnPrev');
        this.btnNext = document.getElementById('btnNext');
        
        // Auto control - Status
        this.stateBadge = document.getElementById('stateBadge');
        this.progressText = document.getElementById('progressText');
        this.cycleCount = document.getElementById('cycleCount');
        
        // Auto control - Config
        this.nValue = document.getElementById('nValue');
        this.intervalValue = document.getElementById('intervalValue');
        this.nMinus = document.getElementById('nMinus');
        this.nPlus = document.getElementById('nPlus');
        this.intervalMinus = document.getElementById('intervalMinus');
        this.intervalPlus = document.getElementById('intervalPlus');
        
        // Auto control - Buttons
        this.btnStart = document.getElementById('btnStart');
        this.btnPause = document.getElementById('btnPause');
        this.btnResume = document.getElementById('btnResume');
        this.btnStop = document.getElementById('btnStop');
        
        // Toast
        this.toast = document.getElementById('toast');
    }
    
    bindEvents() {
        // Tab switching
        this.tabManual.addEventListener('click', () => this.switchMode('manual'));
        this.tabAuto.addEventListener('click', () => this.switchMode('auto'));
        
        // Manual control
        this.btnPrev.addEventListener('click', () => this.manualControl('prev'));
        this.btnNext.addEventListener('click', () => this.manualControl('next'));
        
        // Add touch feedback
        [this.btnPrev, this.btnNext].forEach(btn => {
            btn.addEventListener('touchstart', () => btn.classList.add('pressing'));
            btn.addEventListener('touchend', () => btn.classList.remove('pressing'));
        });
        
        // Auto control - Config
        this.nMinus.addEventListener('click', () => this.adjustConfig('n', -1));
        this.nPlus.addEventListener('click', () => this.adjustConfig('n', 1));
        this.intervalMinus.addEventListener('click', () => this.adjustConfig('interval', -0.5));
        this.intervalPlus.addEventListener('click', () => this.adjustConfig('interval', 0.5));
        
        // Auto control - Actions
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
                console.log('WebSocket connected');
                this.updateConnectionStatus('connected');
                this.clearReconnectTimer();
            };
            
            this.ws.onclose = () => {
                console.log('WebSocket disconnected');
                this.updateConnectionStatus('disconnected');
                this.scheduleReconnect();
            };
            
            this.ws.onerror = (error) => {
                console.error('WebSocket error:', error);
            };
            
            this.ws.onmessage = (event) => {
                try {
                    const message = JSON.parse(event.data);
                    this.handleMessage(message);
                } catch (e) {
                    console.error('Message parse error:', e);
                }
            };
        } catch (e) {
            console.error('WebSocket connection failed:', e);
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
            'connected': 'Connected',
            'disconnected': 'Disconnected',
            'connecting': 'Connecting...'
        };
        textEl.textContent = texts[state] || state;
    }
    
    handleMessage(message) {
        switch (message.type) {
            case 'status':
                this.updateStatus(message.data);
                break;
            case 'manual_action':
                // Manual action feedback
                const actionText = message.data.action === 'prev' ? 'Previous' : 'Next';
                if (message.data.success) {
                    this.showToast(`${actionText} ✓`, 'success');
                } else {
                    this.showToast(`${actionText} Failed`, 'error');
                }
                break;
            case 'pong':
                // Heartbeat response
                break;
        }
    }
    
    // ========== API Calls ==========
    
    async loadInitialStatus() {
        try {
            const response = await fetch('/api/status');
            const data = await response.json();
            if (data.success) {
                this.updateStatus(data.status);
            }
        } catch (e) {
            console.error('Failed to get status:', e);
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
                this.showToast(data.error || 'Operation failed', 'error');
            }
        } catch (e) {
            console.error('Manual control failed:', e);
            this.showToast('Network error', 'error');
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
                this.showToast(data.error || 'Operation failed', 'error');
            }
        } catch (e) {
            console.error('Auto control failed:', e);
            this.showToast('Network error', 'error');
        }
    }
    
    async adjustConfig(type, delta) {
        let newValue;
        
        if (type === 'n') {
            newValue = Math.max(1, Math.min(100, this.status.n + delta));
            if (newValue === this.status.n) return;
        } else {
            newValue = Math.max(0.5, Math.min(60, this.status.interval + delta));
            newValue = Math.round(newValue * 10) / 10; // Keep one decimal place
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
            console.error('Config adjustment failed:', e);
        }
    }
    
    // ========== UI Updates ==========
    
    switchMode(mode) {
        this.currentMode = mode;
        
        // Update tabs
        this.tabManual.classList.toggle('active', mode === 'manual');
        this.tabAuto.classList.toggle('active', mode === 'auto');
        
        // Update panels
        this.manualPanel.classList.toggle('active', mode === 'manual');
        this.autoPanel.classList.toggle('active', mode === 'auto');
    }
    
    updateStatus(status) {
        this.status = { ...this.status, ...status };
        
        // Update config display
        this.nValue.textContent = this.status.n;
        this.intervalValue.textContent = this.status.interval.toFixed(1);
        this.cycleCount.textContent = this.status.total_cycles;
        
        // Update status badge
        const stateTexts = {
            'idle': 'Idle',
            'forward': 'Forward',
            'backward': 'Backward',
            'paused': 'Paused'
        };
        this.stateBadge.textContent = stateTexts[this.status.state] || this.status.state;
        this.stateBadge.className = 'status-badge ' + this.status.state;
        
        // Update progress
        if (this.status.state === 'idle') {
            this.progressText.textContent = '--';
        } else {
            const dir = this.status.current_direction === 'forward' ? 'Forward' : 'Backward';
            this.progressText.textContent = `${dir}: ${this.status.current_count}/${this.status.n}`;
        }
        
        // Update button display
        this.updateAutoButtons();
    }
    
    updateAutoButtons() {
        const state = this.status.state;
        
        // Hide all buttons
        this.btnStart.classList.add('hidden');
        this.btnPause.classList.add('hidden');
        this.btnResume.classList.add('hidden');
        this.btnStop.classList.add('hidden');
        
        // Show buttons based on state
        if (state === 'idle') {
            this.btnStart.classList.remove('hidden');
        } else if (state === 'paused') {
            this.btnResume.classList.remove('hidden');
            this.btnStop.classList.remove('hidden');
        } else {
            // forward or backward
            this.btnPause.classList.remove('hidden');
            this.btnStop.classList.remove('hidden');
        }
    }
    
    showToast(message, type = '') {
        this.toast.textContent = message;
        this.toast.className = 'toast ' + type;
        
        // Show
        requestAnimationFrame(() => {
            this.toast.classList.add('show');
        });
        
        // Hide after 2 seconds
        setTimeout(() => {
            this.toast.classList.remove('show');
            setTimeout(() => {
                this.toast.classList.add('hidden');
            }, 300);
        }, 2000);
    }
}

// Start application
document.addEventListener('DOMContentLoaded', () => {
    window.app = new ProjectorController();
});
