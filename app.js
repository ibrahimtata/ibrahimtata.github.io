// --- User Management State (Synchronized with Backend) ---
let users = [];
let currentUser = null;

// Load users from backend
async function fetchUsers() {
    try {
        const response = await fetch('/api/users');
        users = await response.json();
    } catch (err) {
        console.error('Failed to fetch users:', err);
    }
}

// --- Login Logic ---
const loginOverlay = document.getElementById('login-overlay');
const loginForm = document.getElementById('login-form');
const appContainer = document.getElementById('app-container');
const logoutBtn = document.getElementById('logout-btn');
const loggedInUserLabel = document.getElementById('logged-in-user');

loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const usernameInput = document.getElementById('username').value.trim();
    const passwordInput = document.getElementById('password').value;
    const btn = loginForm.querySelector('button');
    
    try {
        const response = await fetch('/api/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: usernameInput, password: passwordInput })
        });
        const data = await response.json();

        if (!data.success) {
            const originalText = btn.innerText;
            btn.innerText = 'ACCESS DENIED';
            btn.style.backgroundColor = '#ef4444';
            loginForm.classList.add('error-shake');
            setTimeout(() => {
                btn.innerText = originalText;
                btn.style.backgroundColor = ''; 
                loginForm.classList.remove('error-shake');
            }, 1500);
            return;
        }

        currentUser = data.user;
        loggedInUserLabel.innerText = `Logged in as: ${currentUser.username}`;

        // Sync local users list for the management table
        await fetchUsers();

        if (currentUser.role === 'Superadmin') {
            document.getElementById('admin-add-user-card').style.display = 'block';
            document.getElementById('admin-users-table-container').style.display = 'block';
            document.getElementById('change-pass-title').innerText = 'Change Password (Admin)';
            document.getElementById('change-username').style.display = 'block';
            document.getElementById('change-username').required = true;
        } else {
            document.getElementById('admin-add-user-card').style.display = 'none';
            document.getElementById('admin-users-table-container').style.display = 'none';
            document.getElementById('change-pass-title').innerText = 'Update My Password';
            document.getElementById('change-username').style.display = 'none';
            document.getElementById('change-username').required = false;
            document.getElementById('change-username').value = currentUser.username;
        }

        const originalText = btn.innerText;
        btn.innerText = 'Authenticating...';
        btn.style.opacity = '0.7';

        // Faster UI transition
        setTimeout(() => {
            loginOverlay.classList.add('fade-out');
            setTimeout(() => {
                loginOverlay.classList.add('hidden');
                appContainer.classList.remove('hidden');
                
                // Initialize modules
                initDashboard();
                renderUsersTable();
                
                btn.innerText = originalText;
                btn.style.opacity = '1';
                document.getElementById('username').value = '';
                document.getElementById('password').value = '';
            }, 300);
        }, 300);
    } catch (err) {
        console.error('Login error:', err);
    }
});

logoutBtn.addEventListener('click', (e) => {
    e.preventDefault();
    currentUser = null;
    appContainer.classList.add('hidden');
    loginOverlay.classList.remove('hidden');
    loginOverlay.classList.remove('fade-out');
    
    // RESTART HACKER ANIMATION
    initLoginCanvas();
});

// --- Navigation Logic ---
const navItems = document.querySelectorAll('.nav-item[data-target]');
const contentPanels = document.querySelectorAll('.content-panel');

navItems.forEach(item => {
    item.addEventListener('click', (e) => {
        e.preventDefault();
        
        // Remove active class from all nav items and panels
        navItems.forEach(nav => nav.classList.remove('active'));
        contentPanels.forEach(panel => panel.classList.add('hidden'));
        contentPanels.forEach(panel => panel.classList.remove('active'));
        
        // Add active class to clicked nav and target panel
        item.classList.add('active');
        const targetId = item.getAttribute('data-target');
        const targetPanel = document.getElementById(targetId);
        if (targetPanel) {
            targetPanel.classList.remove('hidden');
            targetPanel.classList.add('active');
            
            // Auto load logs when tab is clicked
            if (targetId === 'panel-logs') {
                if (typeof loadIncidentLogs === 'function') {
                    loadIncidentLogs();
                }
            }
            
            // Auto load blacklist when policy tab is clicked
            if (targetId === 'panel-policy') {
                if (typeof loadBlacklist === 'function') {
                    loadBlacklist();
                }
            }
        }
    });
});

// --- Admin Panel Logic ---
const addUserForm = document.getElementById('add-user-form');
const changePassForm = document.getElementById('change-pass-form');
const usersTableBody = document.getElementById('users-table-body');

function renderUsersTable() {
    usersTableBody.innerHTML = '';
    users.forEach((u) => {
        const tr = document.createElement('tr');
        const displayPassword = (currentUser && currentUser.role === 'Superadmin') ? u.password : '••••••••';
        
        tr.innerHTML = `
            <td>${u.username}</td>
            <td><span class="tag tag-allow">${u.role}</span></td>
            <td style="font-family: monospace; letter-spacing: 1px;">${displayPassword}</td>
            <td class="actions-cell"></td>
        `;

        const actionsCell = tr.querySelector('.actions-cell');
        if (u.username !== 'ibrahim') {
            const btn = document.createElement('button');
            btn.className = 'action-btn danger';
            btn.innerText = 'Delete';
            btn.addEventListener('click', () => deleteUser(u.username));
            actionsCell.appendChild(btn);
        } else {
            actionsCell.innerHTML = `<span class="text-muted">Protected</span>`;
        }

        usersTableBody.appendChild(tr);
    });
}

// --- Admin Panel Actions (API Bound) ---
if (addUserForm) {
    addUserForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const username = document.getElementById('new-username').value.trim();
        const password = document.getElementById('new-password').value;
        
        const response = await fetch('/api/users', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password, role: 'Operator' })
        });
        const data = await response.json();
        
        if (data.success) {
            console.log(`Operator ${username} created.`);
            addUserForm.reset();
            await fetchUsers();
            renderUsersTable();
        } else {
            console.error(data.message);
            alert(data.message); // Keep failure alert for visibility
        }
    });
}

if (changePassForm) {
    changePassForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const username = document.getElementById('change-username').value.trim();
        const newPassword = document.getElementById('change-new-password').value;

        const response = await fetch('/api/users/change-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, newPassword })
        });
        const data = await response.json();

        if (data.success) {
            alert(`Password updated for ${username}.`);
            changePassForm.reset();
            await fetchUsers();
            renderUsersTable();
        } else {
            alert(data.message);
        }
    });
}

async function deleteUser(username) {
    console.log(`Attempting to delete user: ${username}`);
    if(confirm(`Are you sure you want to delete operator ${username}?`)){
        try {
            const response = await fetch(`/api/users/${username}`, { method: 'DELETE' });
            if (response.ok) {
                console.log(`User ${username} deleted successfully`);
                await fetchUsers();
                renderUsersTable();
            } else {
                const data = await response.json();
                alert(data.message || 'Failed to delete user');
            }
        } catch (err) {
            console.error('Delete user error:', err);
        }
    }
}
// Ensure it's reachable if needed (though addEventListener is used now)
window.deleteUser = deleteUser; 

// --- Dashboard Logic ---
let trafficChartTcp, trafficChartUdp;
let socket;

// Network Flow Topology Globals
let particlesTcp = [];
let particlesUdp = [];
let targetNodeTcp = { x: 0, y: 0, r: 40, baseR: 40, pulse: 0 };
let targetNodeUdp = { x: 0, y: 0, r: 40, baseR: 40, pulse: 0 };
let tickTcp = 0;
let tickUdp = 0;

let layersTcp = [
    { radius: 0.35, count: 8, speed: 0.001, nodes: [], color: '#4a5568' },
    { radius: 0.6, count: 12, speed: -0.0005, nodes: [], color: '#718096' },
    { radius: 0.85, count: 16, speed: 0.0003, nodes: [], color: '#2d3748' }
];

let layersUdp = [
    { radius: 0.35, count: 8, speed: 0.001, nodes: [], color: '#4a5568' },
    { radius: 0.6, count: 12, speed: -0.0005, nodes: [], color: '#718096' },
    { radius: 0.85, count: 16, speed: 0.0003, nodes: [], color: '#2d3748' }
];

// Metric Elements TCP
const metricBwTcp = document.getElementById('metric-bw-tcp');
const metricPpsTcp = document.getElementById('metric-pps-tcp');
const metricConnTcp = document.getElementById('metric-conn-tcp');
const metricBlockedTcp = document.getElementById('metric-blocked-tcp');

// Metric Elements UDP
const metricBwUdp = document.getElementById('metric-bw-udp');
const metricPpsUdp = document.getElementById('metric-pps-udp');
const metricBlockedUdp = document.getElementById('metric-blocked-udp');

const statusBadge = document.getElementById('system-status');
const statusText = document.getElementById('status-text');

let statsTcp = { bw: 0, pps: 0, conn: 0, blocked: 0 };
let statsUdp = { bw: 0, pps: 0, conn: 0, blocked: 0 };

// Chart.js Configuration
Chart.defaults.color = '#adb5bd';
Chart.defaults.font.family = "'Inter', sans-serif";

function createChart(ctxId, label, colorHex, rgbaFill) {
    const canvas = document.getElementById(ctxId);
    if (!canvas) return null;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createLinearGradient(0, 0, 0, 200);
    gradient.addColorStop(0, rgbaFill);
    gradient.addColorStop(1, 'rgba(0,0,0,0)');

    return new Chart(ctx, {
        type: 'line',
        data: {
            labels: Array.from({length: 20}, (_, i) => `-${20-i}s`),
            datasets: [{
                label: label,
                data: Array(20).fill(0),
                borderColor: colorHex,
                backgroundColor: gradient,
                borderWidth: 2,
                pointRadius: 0,
                fill: true,
                tension: 0.4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
                y: { beginAtZero: true, grid: { color: 'rgba(255, 255, 255, 0.05)' } },
                x: { grid: { display: false } }
            },
            animation: { duration: 0 }
        }
    });
}

function initCharts() {
    trafficChartTcp = createChart('trafficVolumeChartTcp', 'TCP Mbps', '#ef4444', 'rgba(239, 68, 68, 0.4)');
    trafficChartUdp = createChart('trafficVolumeChartUdp', 'UDP Mbps', '#facc15', 'rgba(250, 204, 21, 0.4)');
}

// Protocol Chart remains unchanged but removing errant syntax.
function initProtoChart() {
    const ctxProto = document.getElementById('protocolChart');
    if(!ctxProto) return;
    protoChart = new Chart(ctxProto.getContext('2d'), {
        type: 'doughnut',
        data: {
            labels: ['TCP', 'UDP', 'ICMP', 'Other'],
            datasets: [{
                data: [0, 0, 0, 0],
                backgroundColor: ['#3b82f6', '#10b981', '#f59e0b', '#6c757d'],
                borderWidth: 0,
                hoverOffset: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '75%',
            layout: { padding: 10 },
            plugins: { legend: { position: 'right', labels: { usePointStyle: true, padding: 20 } } }
        }
    });
}

// --- Advanced Network Flow Topology ---
function initCanvasInstance(canvasId, isTcp) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    
    const resize = () => {
        const parent = canvas.parentElement;
        canvas.width = parent.clientWidth * dpr;
        canvas.height = (parent.clientHeight || 200) * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0); 
        
        let target = isTcp ? targetNodeTcp : targetNodeUdp;
        target.x = parent.clientWidth / 2;
        target.y = parent.clientHeight / 2;
        
        const maxDist = Math.min(parent.clientWidth, parent.clientHeight);
        let layersArr = isTcp ? layersTcp : layersUdp;
        layersArr.forEach(layer => {
            layer.nodes = [];
            const layerRadius = (maxDist / 2) * layer.radius * 1.5;
            for(let i=0; i<layer.count; i++) {
                layer.nodes.push({
                    angle: (Math.PI * 2 * i) / layer.count,
                    dist: layerRadius,
                    baseDist: layerRadius,
                    x: 0, y: 0,
                    size: Math.random() * 3 + 2,
                    connectedToTarget: Math.random() > 0.4
                });
            }
        });
    };
    
    window.addEventListener('resize', resize);
    resize();
    animateCanvas(canvas, ctx, isTcp);
}

function initCanvas() {
    initCanvasInstance('networkCanvasTcp', true);
    initCanvasInstance('networkCanvasUdp', false);
}

function drawBackgroundGrid(ctx, w, h, isTcp) {
    ctx.strokeStyle = 'rgba(59, 130, 246, 0.02)';
    ctx.lineWidth = 1;

    let targetTick = isTcp ? tickTcp : tickUdp;
    const scanY = (targetTick * 2) % h;
    
    let isAttacking = isTcp ? (window.realAnomalyType === 'syn' || window.realAnomalyType === 'multi') : (window.realAnomalyType === 'udp' || window.realAnomalyType === 'multi');
    let scanCol = isAttacking 
        ? (isTcp ? '239, 68, 68' : '250, 204, 21') 
        : (isTcp ? '239, 68, 68' : '250, 204, 21'); // Base colors

    ctx.fillStyle = `rgba(${scanCol}, ${isAttacking ? 0.1 : 0.02})`;
    ctx.fillRect(0, scanY, w, 20);

    const grad = ctx.createRadialGradient(w/2, h/2, 0, w/2, h/2, w/2);
    grad.addColorStop(0, 'rgba(10, 12, 16, 0.7)');
    grad.addColorStop(1, 'rgba(5, 7, 10, 0.95)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
}

function animateCanvas(canvas, ctx, isTcp) {
    if(isTcp) tickTcp++; else tickUdp++;
    let currentTick = isTcp ? tickTcp : tickUdp;

    const w = canvas.width / (window.devicePixelRatio || 1);
    const h = canvas.height / (window.devicePixelRatio || 1);
    
    ctx.clearRect(0, 0, w, h);
    drawBackgroundGrid(ctx, w, h, isTcp);

    let allActiveNodes = [];
    let layersArr = isTcp ? layersTcp : layersUdp;
    let target = isTcp ? targetNodeTcp : targetNodeUdp;

    layersArr.forEach(layer => {
        layer.nodes.forEach(node => {
            node.angle += layer.speed;
            node.dist = node.baseDist + Math.sin(node.angle * 4 + currentTick * 0.05) * 5;
            node.x = target.x + Math.cos(node.angle) * node.dist;
            node.y = target.y + Math.sin(node.angle) * node.dist * 0.6; 
            allActiveNodes.push({x: node.x, y: node.y, color: layer.color, connected: node.connectedToTarget});
        });
    });

    // Webbing
    ctx.lineWidth = 0.5;
    for(let i = 0; i < allActiveNodes.length; i++) {
        for(let j = i + 1; j < allActiveNodes.length; j++) {
            const dx = allActiveNodes[i].x - allActiveNodes[j].x;
            const dy = allActiveNodes[i].y - allActiveNodes[j].y;
            const dist = Math.sqrt(dx*dx + dy*dy);
            if (dist < 100) {
                ctx.beginPath();
                ctx.moveTo(allActiveNodes[i].x, allActiveNodes[i].y);
                ctx.lineTo(allActiveNodes[j].x, allActiveNodes[j].y);
                const alpha = (1 - (dist / 100)) * 0.1;
                ctx.strokeStyle = `rgba(173, 181, 189, ${alpha})`;
                ctx.stroke();
            }
        }
    }

    // Connections to Core
    let isAttacking = isTcp ? (window.realAnomalyType === 'syn' || window.realAnomalyType === 'multi') : (window.realAnomalyType === 'udp' || window.realAnomalyType === 'multi');
    ctx.lineWidth = 1;
    allActiveNodes.forEach(node => {
        if(node.connected) {
            ctx.beginPath();
            ctx.moveTo(node.x, node.y);
            ctx.lineTo(target.x, target.y);
            let lineAlpha = isAttacking ? 0.3 : 0.05;
            let lineColor = isTcp ? `rgba(239, 68, 68, ${lineAlpha})` : `rgba(250, 204, 21, ${lineAlpha})`;
            ctx.strokeStyle = lineColor;
            ctx.stroke();
            
            ctx.beginPath();
            ctx.arc(node.x, node.y, 2, 0, Math.PI * 2);
            ctx.fillStyle = node.color;
            ctx.fill();
        }
    });

    // Target Server Core
    target.pulse += 0.05;
    target.r = target.baseR + Math.sin(target.pulse) * 1.5;
    
    let coreColorStr = isTcp ? '239, 68, 68' : '250, 204, 21';
    
    const coreGrad = ctx.createRadialGradient(target.x, target.y, 0, target.x, target.y, target.r * 2);
    coreGrad.addColorStop(0, `rgba(${coreColorStr}, ${isAttacking ? 0.9 : 0.3})`);
    coreGrad.addColorStop(1, `rgba(${coreColorStr}, 0)`);
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(target.x, target.y, target.r * 2, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(target.x, target.y, target.r * 0.6, 0, Math.PI * 2);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.strokeStyle = `rgba(${coreColorStr}, 0.8)`;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Shield Rings
    if (isAttacking) {
        const shieldDist = target.r + 20;
        ctx.save();
        ctx.translate(target.x, target.y);
        ctx.rotate(currentTick * 0.02);
        ctx.beginPath();
        ctx.arc(0, 0, shieldDist, 0, Math.PI * 2);
        ctx.strokeStyle = isTcp ? 'rgba(239, 68, 68, 0.6)' : 'rgba(250, 204, 21, 0.6)';
        ctx.lineWidth = 2;
        ctx.setLineDash([10, 15]);
        ctx.stroke();
        ctx.restore();
    }

    // Spawn Particles
    const validSources = allActiveNodes.filter(n => n.connected);
    let partsArr = isTcp ? particlesTcp : particlesUdp;

    if (validSources.length > 0 && Math.random() > (isAttacking ? 0.1 : 0.6)) {
        let spawnCount = isAttacking ? 8 : 1;
        for(let i=0; i<spawnCount; i++){
            let source = validSources[Math.floor(Math.random() * validSources.length)];
            partsArr.push({
                x: source.x, y: source.y,
                tx: target.x, ty: target.y,
                speed: isAttacking ? (isTcp ? 6 : 4) : 2,
                color: isTcp ? '#ef4444' : '#facc15',
                size: isTcp ? 2 : 3,
                life: 1
            });
        }
    }

    // Draw Particles
    for (let i = partsArr.length - 1; i >= 0; i--) {
        let p = partsArr[i];
        let dx = p.tx - p.x;
        let dy = p.ty - p.y;
        let dist = Math.hypot(dx, dy);
        
        if (dist < 5) {
            partsArr.splice(i, 1);
            continue;
        }

        p.x += (dx / dist) * p.speed;
        p.y += (dy / dist) * p.speed;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();
    }

    requestAnimationFrame(() => animateCanvas(canvas, ctx, isTcp));
}

let frontendBlockedIPs = [];

function updateGeoTable(realData = null) {
    const tbody = document.getElementById('intel-table-body');
    if (!tbody) return;

    let html = '';

    if (realData && realData.length > 0) {
        realData.forEach(r => {
            const isBlocked = frontendBlockedIPs.includes(r.ip);
            const statusTag = isBlocked ? `<span class="tag tag-block">BLOCKED</span>` : `<span class="tag tag-allow">Passed</span>`;
            const actionBtn = isBlocked 
                ? `<button class="action-btn" style="background:#4b5563; padding: 4px 8px; font-size:10px; color:white; border:none;" onclick="unblockIp('${r.ip}')">Unblock</button>` 
                : `<button class="action-btn danger" style="padding: 4px 8px; font-size:10px" onclick="blockIp('${r.ip}')">Block</button>`;
                
            html += `<tr style="${isBlocked ? 'opacity: 0.5;' : ''}">
                <td>${r.ip}</td>
                <td>${r.asn}</td>
                <td>${r.flows}</td>
                <td>${statusTag}</td>
                <td>${actionBtn}</td>
            </tr>`;
        });
    } else {
        html = '<tr><td colspan="5" style="text-align: center; color: var(--text-muted); padding: 20px;">No Active Flows Detected</td></tr>';
    }
    tbody.innerHTML = html;
}

window.blockIp = async function(ip) {
    try {
        await fetch('/api/block-ip', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ip })
        });
        if (document.getElementById('panel-policy').classList.contains('active')) {
            loadBlacklist();
        }
    } catch (err) {
        console.error('Failed to block IP:', err);
    }
};

window.unblockIp = async function(ip) {
    try {
        await fetch('/api/unblock-ip', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ip })
        });
        if (document.getElementById('panel-policy').classList.contains('active')) {
            loadBlacklist();
        }
    } catch (err) {
        console.error('Failed to unblock IP:', err);
    }
};

async function loadBlacklist() {
    const tbody = document.getElementById('blacklist-table-body');
    if (!tbody) return;

    tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--text-muted); padding: 20px;">Fetching blacklist...</td></tr>';

    try {
        const res = await fetch('/api/blocked-ips');
        const data = await res.json();

        if (data && data.length > 0) {
            let html = '';
            data.forEach(b => {
                // If timestamp exists from DB, use it. Otherwise use current date
                let timeStr = b.timestamp ? new Date(b.timestamp).toLocaleString() : new Date().toLocaleString();
                // Ensure backward compatibility since earlier server returned strings array
                let actualIp = typeof b === 'string' ? b : b.ip; 
                let actualTime = typeof b === 'string' ? timeStr : timeStr;

                html += `<tr>
                    <td style="font-family:monospace; color:var(--accent-blue)">${actualIp}</td>
                    <td>${actualTime}</td>
                    <td><span class="tag tag-block">BLOCKED</span></td>
                    <td><button class="action-btn" style="background:#4b5563; padding: 6px 12px; font-size:11px; color:white; border:none;" onclick="unblockIp('${actualIp}')">Unblock</button></td>
                </tr>`;
            });
            tbody.innerHTML = html;
        } else {
            tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--success); padding: 20px;">Kara listede IP bulunmuyor.</td></tr>';
        }
    } catch (err) {
        tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--danger); padding: 20px;">Error loading blacklist.</td></tr>';
    }
}

async function loadIncidentLogs() {
    const tbody = document.getElementById('logs-table-body');
    if (!tbody) return;
    
    tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: var(--text-muted); padding: 20px;">Fetching logs...</td></tr>';
    
    try {
        const res = await fetch('/api/logs');
        const data = await res.json();
        
        if (data.success && data.logs && data.logs.length > 0) {
            let html = '';
            data.logs.forEach(log => {
                const ts = new Date(log.timestamp).toLocaleString();
                const score = (log.security_analysis.confidence_score * 100).toFixed(0);
                const threatClass = log.security_analysis.threat_type === 'TCP_Flood' ? 'text-danger' : 'text-warning';
                
                html += `<tr>
                    <td>${ts}</td>
                    <td style="font-family:monospace; color:var(--accent-blue)">${log.destination_ip}:${log.destination_port}</td>
                    <td><span class="tag" style="background:rgba(255,255,255,0.1)">${log.protocol}</span></td>
                    <td>${log.current_bw ? log.current_bw.toFixed(2) : '0.00'} Mbps / ${log.current_pps ? log.current_pps : 0} pps</td>
                    <td class="${threatClass} font-bold">${log.security_analysis.threat_type}</td>
                    <td>
                        <div style="display:flex; align-items:center; gap:8px;">
                            <div style="flex-grow:1; background:rgba(255,255,255,0.1); height:6px; border-radius:3px; overflow:hidden;">
                                <div style="width:${score}%; background:var(--danger); height:100%;"></div>
                            </div>
                            <span style="font-size:11px;">${score}%</span>
                        </div>
                    </td>
                </tr>`;
            });
            tbody.innerHTML = html;
        } else {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: var(--success); padding: 20px;">No anomalies logged recently.</td></tr>';
        }
    } catch (err) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: var(--danger); padding: 20px;">Error loading logs.</td></tr>';
    }
}

// Hook up refresh btn
document.addEventListener('DOMContentLoaded', () => {
    const btn = document.getElementById('refresh-logs-btn');
    if(btn) {
        btn.addEventListener('click', loadIncidentLogs);
    }

    const blBtn = document.getElementById('refresh-blacklist-btn');
    if(blBtn) {
        blBtn.addEventListener('click', loadBlacklist);
    }
});

function initSocket() {
    if (typeof io === 'undefined') {
        console.error('Socket.io bulunamadı! server.js çalıştırıp http://localhost:3000 adresini kullan.');
        return;
    }

    socket = io();

    // ─── Stabilization Window ─────────────────────────────────────────────────
    // Dashboard bağlandığında ilk 4 saniye içinde anomaly alert tetiklenmez.
    // Bu, sunucu başlangıcındaki küçük trafiğin yanlış alarm üretmesini önler.
    let stabilized = false;
    setTimeout(() => { stabilized = true; }, 4000);

    // ─── Anomaly Thresholds (server.js ile eşleştirildi) ─────────────────────
    const BW_THRESHOLD  = 50;    // Mbps (server.js ile eşleştirildi)
    const PPS_THRESHOLD = 1000;  // paket/sn

    socket.on('network-stats', (newStats) => {
        statsTcp = newStats.tcp;
        statsUdp = newStats.udp;
        const topIPs = newStats.realIPs;
        if (newStats.blockedIPs) {
            frontendBlockedIPs = newStats.blockedIPs;
        }

        // ── DOM metrikleri — TCP ──────────────────────────────────────────────
        metricBwTcp.innerText      = statsTcp.bw.toFixed(2);
        metricPpsTcp.innerText     = Math.floor(statsTcp.pps).toLocaleString();
        metricConnTcp.innerText    = Math.floor(statsTcp.conn).toLocaleString();
        metricBlockedTcp.innerText = Math.floor(statsTcp.blocked).toLocaleString();

        // ── DOM metrikleri — UDP ──────────────────────────────────────────────
        metricBwUdp.innerText      = statsUdp.bw.toFixed(2);
        metricPpsUdp.innerText     = Math.floor(statsUdp.pps).toLocaleString();
        metricBlockedUdp.innerText = Math.floor(statsUdp.blocked).toLocaleString();

        // ── Anomaly tespiti (stabilization window içindeyse alert gösterme) ──
        let isTcpAnomaly = statsTcp.bw > BW_THRESHOLD || statsTcp.pps > PPS_THRESHOLD;
        let isUdpAnomaly = statsUdp.bw > BW_THRESHOLD || statsUdp.pps > PPS_THRESHOLD;

        window.realAnomalyType = 'normal';

        if (stabilized) {
            if (isTcpAnomaly && isUdpAnomaly) {
                window.realAnomalyType = 'multi';
                statusBadge.className  = 'status-badge danger pulse-glow';
                statusText.innerText   = 'KRİTİK: ÇOK VEKTÖRLÜ ANOMALİ TESPİT EDİLDİ';
            } else if (isTcpAnomaly) {
                window.realAnomalyType = 'syn';
                statusBadge.className  = 'status-badge danger pulse-glow';
                statusText.innerText   = 'KRİTİK: TCP/SYN VOLÜMETRİK ANOMALİ';
            } else if (isUdpAnomaly) {
                window.realAnomalyType = 'udp';
                statusBadge.className  = 'status-badge danger pulse-glow';
                statusText.innerText   = 'KRİTİK: UDP/AMP VOLÜMETRİK ANOMALİ';
            } else {
                statusBadge.className = 'status-badge safe';
                statusText.textContent = 'DURUM: GÜVENLİ';
            }
        } else {
            // Stabilization süresince her zaman secure göster
            statusBadge.className  = 'status-badge safe';
            statusText.textContent = 'DURUM: GÜVENLİ';
        }

        // ── Grafik güncellemeleri ─────────────────────────────────────────────
        if (trafficChartTcp) {
            const dataArr = trafficChartTcp.data.datasets[0].data;
            dataArr.push(statsTcp.bw);
            dataArr.shift();
            trafficChartTcp.update();
        }

        if (trafficChartUdp) {
            const dataArr = trafficChartUdp.data.datasets[0].data;
            dataArr.push(statsUdp.bw);
            dataArr.shift();
            trafficChartUdp.update();
        }

        // ── IP tablosu ────────────────────────────────────────────────────────
        updateGeoTable(topIPs);
    });
}

// --- Dashboard Expansion Features ---

// 1. Wave Visualizer (Advanced Analytics)
function initWaveCanvas() {
    const canvas = document.getElementById('waveCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    
    let w, h;
    let waves = [];

    function initWaves() {
        w = canvas.width = canvas.offsetWidth;
        h = canvas.height = canvas.offsetHeight;
        waves = [
            { y: h * 0.5, length: 120, amplitude: 15, speed: 0.015, phase: 0, color: 'rgba(59, 130, 246, 0.4)' }, 
            { y: h * 0.52, length: 180, amplitude: 25, speed: 0.02, phase: 1, color: 'rgba(59, 130, 246, 0.2)' },
            { y: h * 0.48, length: 100, amplitude: 10, speed: 0.01, phase: 2, color: 'rgba(139, 92, 246, 0.3)' }
        ];
    }

    function animate() {
        const panel = document.getElementById('panel-analytics');
        if (!panel || panel.classList.contains('hidden')) {
            requestAnimationFrame(animate);
            return;
        }

        // If not initialized or size is 0
        if (!w || w === 0 || canvas.width === 0) {
            initWaves();
        }

        ctx.fillStyle = 'rgba(10, 12, 16, 0.15)'; // Trail
        ctx.fillRect(0, 0, w, h);
        
        // More sensitive intensity for real-world low-packet traffic
        const currentPps = (typeof statsTcp !== 'undefined' ? statsTcp.pps : 0) + (typeof statsUdp !== 'undefined' ? statsUdp.pps : 0);
        const intensity = currentPps ? Math.min(currentPps / 1000, 6) : 0; 

        waves.forEach((wave, i) => {
            let simMode = window.realAnomalyType || 'normal';
            
            // Dynamic Color based on simulationMode
            let targetColor = 'rgba(59, 130, 246, 0.4)'; // Default Blue
            let secondaryColor = 'rgba(59, 130, 246, 0)';

            if (simMode === 'syn') {
                targetColor = i === 2 ? 'rgba(239, 68, 68, 0.5)' : 'rgba(239, 68, 68, 0.3)';
                secondaryColor = 'rgba(239, 68, 68, 0)';
            } else if (simMode === 'udp') {
                targetColor = i === 1 ? 'rgba(245, 158, 11, 0.5)' : 'rgba(245, 158, 11, 0.3)';
                secondaryColor = 'rgba(245, 158, 11, 0)';
            } else if (i === 2) {
                targetColor = 'rgba(139, 92, 246, 0.3)'; // Purple accent for normal
            }

            ctx.beginPath();
            ctx.moveTo(0, h);
            ctx.lineTo(0, wave.y);
            
            for (let x = 0; x < w; x++) {
                const angle = (x / (wave.length / (1 + intensity * 0.2))) + wave.phase;
                const dynamicAmp = wave.amplitude * (1 + intensity);
                const noise = Math.sin(x * 0.05 + wave.phase * 5) * 2 * intensity;
                const y = wave.y + Math.sin(angle) * dynamicAmp + noise;
                ctx.lineTo(x, y);
            }
            
            ctx.lineTo(w, h);
            ctx.closePath();
            
            const grad = ctx.createLinearGradient(0, wave.y - 100, 0, h);
            grad.addColorStop(0, targetColor);
            grad.addColorStop(1, secondaryColor);
            
            ctx.fillStyle = grad;
            ctx.fill();
            
            // Draw a thin top line
            ctx.beginPath();
            ctx.moveTo(0, wave.y);
            for (let x = 0; x < w; x++) {
                const angle = (x / (wave.length / (1 + intensity * 0.2))) + wave.phase;
                const dynamicAmp = wave.amplitude * (1 + intensity);
                const noise = Math.sin(x * 0.05 + wave.phase * 5) * 2 * intensity;
                const y = wave.y + Math.sin(angle) * dynamicAmp + noise;
                ctx.lineTo(x, y);
            }
            const lineOpacity = 0.1 + intensity * 0.1;
            ctx.strokeStyle = simMode === 'normal' ? `rgba(255, 255, 255, ${lineOpacity})` : targetColor;
            ctx.lineWidth = 1;
            ctx.stroke();

            wave.phase += wave.speed * (1 + intensity * 0.6);
        });

        // Update secondary metrics
        const jitterEl = document.getElementById('jitter-metric');
        const entropyEl = document.getElementById('entropy-metric');
        
        let simMode = window.realAnomalyType || 'normal';

        if (simMode !== 'normal') {
            const jitterValue = (Math.random() * 5 + 15).toFixed(2);
            const entropyValue = (Math.random() * 2 + 6).toFixed(1);
            if (jitterEl) jitterEl.innerText = `${jitterValue}ms (High Variance)`;
            if (entropyEl) {
                entropyEl.innerText = `${entropyValue} (Critical)`;
                entropyEl.className = 'big-metric high-danger pulse';
            }
        } else {
            const normalJitter = (0.01 + Math.random() * 0.02).toFixed(2);
            if (jitterEl) jitterEl.innerText = `${normalJitter}ms (Stable)`;
            if (entropyEl) {
                entropyEl.innerText = '0.0 (N/A)';
                entropyEl.className = 'big-metric';
            }
        }

        requestAnimationFrame(animate);
    }

    window.addEventListener('resize', initWaves);
    animate();
}

// Search Functionality
function initSearch() {
    const searchInput = document.getElementById('user-search');
    if (!searchInput) return;
    
    searchInput.addEventListener('input', (e) => {
        const term = e.target.value.toLowerCase();
        const rows = document.querySelectorAll('#users-table-body tr');
        rows.forEach(row => {
            const text = row.innerText.toLowerCase();
            row.style.display = text.includes(term) ? '' : 'none';
        });
    });
}

// 2. Threat Intel Feed
function populateIntel() {
    const table = document.getElementById('intel-table-body');
    const feed = document.getElementById('intel-feed');
    if (!table || !feed) return;

    table.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--text-muted); padding: 20px;">No Live Threats</td></tr>';
    feed.innerHTML = '<div class="intel-msg"><span class="text-muted">Awaiting threat intelligence...</span></div>';
}

// 3. Policy Rule Toggles
function initPolicyControls() {
    const switches = document.querySelectorAll('#panel-policy .switch input');
    switches.forEach(sw => {
        sw.addEventListener('change', (e) => {
            const ruleName = e.target.closest('.policy-item').querySelector('h3').innerText;
            const status = e.target.checked ? 'ENABLED' : 'DISABLED';
            // Visual feedback loop
            console.log(`Policy Update: ${ruleName} is now ${status}`);
        });
    });
}

// Hook into Dashboard Init
function initDashboard() {
    initCharts();
    initCanvas();
    initSocket();
    initWaveCanvas();
    populateIntel();
    initPolicyControls();
    initSearch();
}

// 4. Password Visibility Toggles
function initPasswordToggles() {
    const toggles = document.querySelectorAll('.password-toggle');
    toggles.forEach(toggle => {
        toggle.addEventListener('click', () => {
            const targetId = toggle.getAttribute('data-target');
            const input = document.getElementById(targetId);
            if (input) {
                if (input.type === 'password') {
                    input.type = 'text';
                    toggle.innerText = '🙈'; // Monkey seeing no evil (hidden) or closed eye
                } else {
                    input.type = 'password';
                    toggle.innerText = '👁️'; // Open eye
                }
            }
        });
    });
}
// --- Professional Polygon Network Background ---
function initLoginCanvas() {
    const canvas = document.getElementById('login-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    let width = canvas.width = window.innerWidth;
    let height = canvas.height = window.innerHeight;

    let particles = [];
    const maxParticles = 120; // Increased count
    const maxDist = 150;
    
    let mouse = { x: null, y: null, radius: 180 };

    window.addEventListener('mousemove', (event) => {
        mouse.x = event.x;
        mouse.y = event.y;
    });

    window.addEventListener('mouseout', () => {
        mouse.x = null;
        mouse.y = null;
    });

    class Particle {
        constructor() {
            this.x = Math.random() * width;
            this.y = Math.random() * height;
            this.vx = (Math.random() - 0.5) * 1.2;
            this.vy = (Math.random() - 0.5) * 1.2;
            this.radius = Math.random() * 8 + 4;
            this.sides = Math.random() > 0.5 ? 6 : 5; // Hexagon or Pentagon
            this.angle = Math.random() * Math.PI * 2;
            this.vAngle = (Math.random() - 0.5) * 0.02;
        }
        
        update() {
            this.x += this.vx;
            this.y += this.vy;
            this.angle += this.vAngle;

            // Bounce off edges
            if (this.x < 0 || this.x > width) this.vx *= -1;
            if (this.y < 0 || this.y > height) this.vy *= -1;

            // Mouse interaction: push away slightly
            if (mouse.x != null) {
                let dx = this.x - mouse.x;
                let dy = this.y - mouse.y;
                let dist = Math.sqrt(dx * dx + dy * dy);
                if (dist < mouse.radius) {
                    const forceDirectionX = dx / dist;
                    const forceDirectionY = dy / dist;
                    const force = (mouse.radius - dist) / mouse.radius;
                    this.x += forceDirectionX * force * 1.5;
                    this.y += forceDirectionY * force * 1.5;
                }
            }
        }

        draw() {
            ctx.beginPath();
            for (let i = 0; i < this.sides; i++) {
                const currentAngle = this.angle + (i * 2 * Math.PI / this.sides);
                const px = this.x + this.radius * Math.cos(currentAngle);
                const py = this.y + this.radius * Math.sin(currentAngle);
                if (i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.fillStyle = "rgba(59, 130, 246, 0.2)";
            ctx.fill();
            ctx.strokeStyle = "rgba(59, 130, 246, 0.8)";
            ctx.lineWidth = 1;
            ctx.stroke();
        }
    }

    function init() {
        particles = [];
        for (let i = 0; i < maxParticles; i++) {
            particles.push(new Particle());
        }
    }

    let animationFrameId;

    function draw() {
        // Clear background precisely
        ctx.clearRect(0, 0, width, height);

        // Draw connections
        for (let i = 0; i < particles.length; i++) {
            for (let j = i + 1; j < particles.length; j++) {
                const dx = particles[i].x - particles[j].x;
                const dy = particles[i].y - particles[j].y;
                const dist = Math.sqrt(dx * dx + dy * dy);

                if (dist < maxDist) {
                    ctx.beginPath();
                    ctx.moveTo(particles[i].x, particles[i].y);
                    ctx.lineTo(particles[j].x, particles[j].y);
                    const alpha = (1 - dist / maxDist) * 0.5;
                    ctx.strokeStyle = `rgba(59, 130, 246, ${alpha})`;
                    ctx.lineWidth = 1;
                    ctx.stroke();
                }
            }

            // Draw connection to mouse
            if (mouse.x != null) {
                const dx = particles[i].x - mouse.x;
                const dy = particles[i].y - mouse.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist < mouse.radius) {
                    ctx.beginPath();
                    ctx.moveTo(particles[i].x, particles[i].y);
                    ctx.lineTo(mouse.x, mouse.y);
                    const alpha = (1 - dist / mouse.radius) * 0.8;
                    ctx.strokeStyle = `rgba(59, 130, 246, ${alpha})`;
                    ctx.lineWidth = 1.5;
                    ctx.stroke();
                }
            }
        }

        particles.forEach(p => {
            p.update();
            p.draw();
        });

        animationFrameId = requestAnimationFrame(draw);
    }

    init();
    draw();

    window.addEventListener('resize', () => {
        width = canvas.width = window.innerWidth;
        height = canvas.height = window.innerHeight;
        init();
    });

    const observer = new MutationObserver(() => {
        if (loginOverlay.classList.contains('fade-out')) {
            cancelAnimationFrame(animationFrameId);
            observer.disconnect();
        }
    });
    observer.observe(loginOverlay, { attributes: true, attributeFilter: ['class'] });
}

// Start animation and toggles immediately
const startup = () => {
    initLoginCanvas();
    initPasswordToggles();
};

document.addEventListener('DOMContentLoaded', startup);
if (document.readyState === 'complete' || document.readyState === 'interactive') {
    startup();
}
