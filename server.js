const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const net = require('net');
const dgram = require('dgram');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const crypto = require('crypto');
const fs = require('fs');
const { MongoClient } = require('mongodb');
const { exec } = require('child_process');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

const PORT = 3000;
const TCP_PORT = 8080;
const UDP_PORT = 8081;

app.use(express.static(__dirname));
app.use(express.json());

// --- ENCRYPTION HELPER ---
const ENCRYPTION_KEY = 'v8y/B?E(H+MbQeThWmZq4t7w!z%C&F)J'; // 32 characters
const IV_LENGTH = 16;

function encrypt(text) {
    if (!text) return text;
    let iv = crypto.randomBytes(IV_LENGTH);
    let cipher = crypto.createCipheriv('aes-256-cbc', Buffer.from(ENCRYPTION_KEY), iv);
    let encrypted = cipher.update(text);
    encrypted = Buffer.concat([encrypted, cipher.final()]);
    return iv.toString('hex') + ':' + encrypted.toString('hex');
}

function decrypt(text) {
    if (!text || !text.includes(':')) return text;
    let textParts = text.split(':');
    let iv = Buffer.from(textParts.shift(), 'hex');
    let encryptedText = Buffer.from(textParts.join(':'), 'hex');
    let decipher = crypto.createDecipheriv('aes-256-cbc', Buffer.from(ENCRYPTION_KEY), iv);
    let decrypted = decipher.update(encryptedText);
    decrypted = Buffer.concat([decrypted, decipher.final()]);
    return decrypted.toString();
}

// --- DATABASE INITIALIZATION ---
const db = new sqlite3.Database(path.join(__dirname, 'users.db'));

db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE,
        password TEXT,
        role TEXT
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS blocked_ips (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ip TEXT UNIQUE,
        timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    db.get("SELECT * FROM users WHERE username = 'ibrahim'", (err, row) => {
        if (!row) {
            const encryptedPassword = encrypt('ibrahim');
            db.run("INSERT INTO users (username, password, role) VALUES (?, ?, ?)", ['ibrahim', encryptedPassword, 'Superadmin']);
            console.log("Primary admin 'ibrahim' created.");
        }
    });

    // Load blocked IPs to memory
    db.all("SELECT ip FROM blocked_ips", (err, rows) => {
        if (!err && rows) {
            rows.forEach(r => blockedIPs.add(r.ip));
            console.log(`Loaded ${blockedIPs.size} blocked IPs from database.`);
        }
    });
});

// --- MONGODB INITIALIZATION ---
let mongoClient;
let dbMongo;
let logsCollection;
const MONGO_URL = "mongodb://127.0.0.1:27017/";
const DB_NAME = "network_security_db";
const COLLECTION_NAME = "traffic_logs";

(async function initMongoDB() {
    try {
        mongoClient = new MongoClient(MONGO_URL);
        await mongoClient.connect();
        dbMongo = mongoClient.db(DB_NAME);
        logsCollection = dbMongo.collection(COLLECTION_NAME);
        console.log(`✅  MongoDB bağlantısı başarılı: ${DB_NAME}`);
    } catch (err) {
        console.error('❌  MongoDB Connection Error:', err);
    }
})();

// API: Authentication
app.post('/api/login', (req, res) => {
    const { username, password } = req.body;
    db.get("SELECT * FROM users WHERE username = ?", [username], (err, user) => {
        if (err) return res.status(500).json({ success: false, message: 'Database error' });
        if (user) {
            const decryptedStoredPassword = decrypt(user.password);
            if (decryptedStoredPassword === password) {
                res.json({ success: true, user: { username: user.username, role: user.role } });
                return;
            }
        }
        res.status(401).json({ success: false, message: 'Invalid credentials' });
    });
});

// API: Get Users
app.get('/api/users', (req, res) => {
    db.all("SELECT id, username, password, role FROM users", (err, rows) => {
        if (err) return res.status(500).json({ success: false, message: 'Database error' });
        const decryptedRows = rows.map(u => ({
            ...u,
            password: decrypt(u.password)
        }));
        res.json(decryptedRows);
    });
});

// API: Add User
app.post('/api/users', (req, res) => {
    const { username, password, role } = req.body;
    const encryptedPassword = encrypt(password);
    db.run("INSERT INTO users (username, password, role) VALUES (?, ?, ?)", [username, encryptedPassword, role], function(err) {
        if (err) {
            if (err.message.includes('UNIQUE constraint failed')) {
                return res.status(400).json({ success: false, message: 'User already exists' });
            }
            return res.status(500).json({ success: false, message: 'Database error' });
        }
        res.json({ success: true });
    });
});

// API: Change Password
app.post('/api/users/change-password', (req, res) => {
    const { username, newPassword } = req.body;
    const encryptedPassword = encrypt(newPassword);
    db.run("UPDATE users SET password = ? WHERE username = ?", [encryptedPassword, username], function(err) {
        if (err) return res.status(500).json({ success: false, message: 'Database error' });
        if (this.changes === 0) return res.status(404).json({ success: false, message: 'User not found' });
        res.json({ success: true });
    });
});

// API: Delete User
app.delete('/api/users/:username', (req, res) => {
    const { username } = req.params;
    if (username === 'ibrahim') return res.status(403).json({ message: 'Cannot delete primary admin' });
    db.run("DELETE FROM users WHERE username = ?", [username], function(err) {
        if (err) return res.status(500).json({ success: false, message: 'Database error' });
        res.json({ success: true });
    });
});

// --- IP BLOCKLIST SET ---
let blockedIPs = new Set(); // Also initialized near top but populated by sqlite

// API: Block IP
app.post('/api/block-ip', (req, res) => {
    const { ip } = req.body;
    if (ip) {
        blockedIPs.add(ip);
        db.run("INSERT OR IGNORE INTO blocked_ips (ip) VALUES (?)", [ip], (err) => {
            if (err) console.error("DB error blocking IP", err);
        });

        if (process.platform === 'win32') {
            exec(`netsh advfirewall firewall add rule name="DDoS_Block_${ip}" dir=in action=block remoteip=${ip}`, (err) => {
                if (err) console.error(`[OS] Firewall rule creation failed for ${ip}:`, err.message);
                else console.log(`[OS] Firewall block applied for ${ip}`);
            });
        }
        
        // Explicitly sever active TCP connections for this IP
        activeSockets.forEach(socket => {
            const remoteIp = (socket.remoteAddress || '').replace('::ffff:', '');
            if (remoteIp === ip) {
                statsTcp.blocked++;
                socket.destroy();
                activeSockets.delete(socket);
                console.log(`[TCP] Severed active connection from blocked IP: ${ip}`);
            }
        });

        res.json({ success: true, message: `IP blocked: ${ip}` });
    } else {
        res.status(400).json({ success: false });
    }
});

// API: Unblock IP
app.post('/api/unblock-ip', (req, res) => {
    const { ip } = req.body;
    if (ip) {
        blockedIPs.delete(ip);
        db.run("DELETE FROM blocked_ips WHERE ip = ?", [ip], (err) => {
            if (err) console.error("DB error unblocking IP", err);
        });

        if (process.platform === 'win32') {
            exec(`netsh advfirewall firewall delete rule name="DDoS_Block_${ip}"`, (err) => {
                if (err) console.error(`[OS] Firewall rule deletion failed for ${ip}:`, err.message);
                else console.log(`[OS] Firewall block removed for ${ip}`);
            });
        }

        res.json({ success: true, message: `IP unblocked: ${ip}` });
    } else {
        res.status(400).json({ success: false });
    }
});

// API: Get Blocked IPs
app.get('/api/blocked-ips', (req, res) => {
    db.all("SELECT ip, timestamp FROM blocked_ips ORDER BY timestamp DESC", (err, rows) => {
        if (err) return res.status(500).json({ success: false });
        res.json(rows);
    });
});

// --- LOGGING ENGINE ---
const LOG_FILE = path.join(__dirname, 'attack_log.txt');

// Ensure log file exists and write session separator
if (!fs.existsSync(LOG_FILE)) {
    fs.writeFileSync(LOG_FILE, '--- DDOS MITIGATION LOG ---\n');
}
const sessionLine = `\n${'='.repeat(60)}\n[SESSION START] ${new Date().toISOString()}\n${'='.repeat(60)}\n`;
fs.appendFileSync(LOG_FILE, sessionLine);

function logEvent(type, protocol, message) {
    const timestamp = new Date().toISOString();
    const logLine = `[${timestamp}] [${type}] [${protocol}] ${message}\n`;
    fs.appendFile(LOG_FILE, logLine, (err) => {
        if (err) console.error('Failed to write to log file:', err);
    });
}

// API: Get Logs
app.get('/api/logs', async (req, res) => {
    if (!logsCollection) {
        return res.status(500).json({ success: false, message: 'MongoDB not connected' });
    }
    try {
        // Son anomalileri çekip liste olarak veriyoruz
        const anomalies = await logsCollection.find({ "security_analysis.is_anomaly": true })
            .sort({ timestamp: -1 })
            .limit(100)
            .toArray();
        res.json({ success: true, logs: anomalies });
    } catch (err) {
        res.status(500).json({ success: false, message: 'DB Error' });
    }
});

// --- TRAFFIC LOG BUFFER (Max 5000 per sec) ---
let logsBuffer = [];
const MAX_LOGS_PER_SEC = 5000;

// --- REAL-TIME TRAFFIC STATE ---
let realTraffic = {
    tcpBytes: 0,
    udpBytes: 0,
    tcpPackets: 0,
    udpPackets: 0
};

// --- IP TRACKING ---
let liveIPs = {};

function getMockASN(ip) {
    if (ip === '127.0.0.1' || ip === '::1') return 'AS-LOCAL';
    const firstOctet = parseInt(ip.split('.')[0]);
    if (firstOctet < 50) return `AS${1000 + firstOctet}`;
    if (firstOctet < 150) return `AS${5000 + firstOctet}`;
    return `AS${20000 + firstOctet}`;
}

// --- NETWORK STATE MANAGEMENT ---
let statsTcp = { bw: 0, pps: 0, conn: 0, blocked: 0 };
let statsUdp = { bw: 0, pps: 0, conn: 0, blocked: 0 };

// Active connections tracker for enforcing dynamic IP blocks on persistent TCP connections
let activeSockets = new Set();

// ─── TCP Listener (Port 8080) ───────────────────────────────────────────────
const tcpMonitor = net.createServer((socket) => {
    activeSockets.add(socket);
    socket.on('close', () => { activeSockets.delete(socket); });
    const remoteIp = (socket.remoteAddress || '').replace('::ffff:', '');
    if (blockedIPs.has(remoteIp)) {
        statsTcp.blocked++;
        socket.destroy();
        return;
    }

    const localIp = socket.localAddress || '10.0.0.5';
    statsTcp.conn++;
    liveIPs[remoteIp] = (liveIPs[remoteIp] || 0) + 1;

    socket.on('data', (data) => {
        if (blockedIPs.has(remoteIp)) {
            statsTcp.blocked++;
            socket.destroy();
            return;
        }

        realTraffic.tcpBytes += data.length;
        realTraffic.tcpPackets++;
        liveIPs[remoteIp]++;

        if (logsBuffer.length < MAX_LOGS_PER_SEC) {
            logsBuffer.push({
                timestamp: new Date().toISOString(),
                source_ip: remoteIp,
                destination_ip: localIp,
                destination_port: TCP_PORT,
                protocol: 'TCP',
                packet_size_bytes: data.length
            });
        }
    });
    socket.on('end',   () => { if (statsTcp.conn > 0) statsTcp.conn--; });
    socket.on('error', () => { if (statsTcp.conn > 0) statsTcp.conn--; });
});

tcpMonitor.on('error', (err) => {
    console.error(`❌  TCP Monitor Error: ${err.message}`);
});

tcpMonitor.listen(TCP_PORT, '0.0.0.0', () => {
    console.log(`\n🛡️  TCP Monitor aktif  →  0.0.0.0:${TCP_PORT}`);
});

// ─── UDP Listener (Port 8081) ───────────────────────────────────────────────
const udpMonitor = dgram.createSocket('udp4');

udpMonitor.on('error', (err) => {
    console.error(`❌  UDP Monitor Error: ${err.message}`);
    udpMonitor.close();
});

udpMonitor.on('message', (msg, rinfo) => {
    const remoteIp = rinfo.address;
    if (blockedIPs.has(remoteIp)) {
        statsUdp.blocked++;
        return;
    }

    const localIp = udpMonitor.address() ? udpMonitor.address().address : '10.0.0.5';
    realTraffic.udpBytes   += msg.length;
    realTraffic.udpPackets += 1;
    liveIPs[remoteIp] = (liveIPs[remoteIp] || 0) + 1;

    if (logsBuffer.length < MAX_LOGS_PER_SEC) {
        logsBuffer.push({
            timestamp: new Date().toISOString(),
            source_ip: remoteIp,
            destination_ip: localIp,
            destination_port: UDP_PORT,
            protocol: 'UDP',
            packet_size_bytes: msg.length
        });
    }
});

udpMonitor.on('listening', () => {
    const addr = udpMonitor.address();
    console.log(`🛡️  UDP Monitor aktif  →  ${addr.address}:${addr.port}`);
});

udpMonitor.bind(UDP_PORT, '0.0.0.0');

// ─── MAIN ENGINE — Her saniye istatistikleri hesapla ve yayımla ─────────────
//
// Bandwidth birimi: Mbps (Megabit/sn) — gerçek local trafik için mantıklı.
// Eski 500× çarpan false-positive üretiyordu, kaldırıldı.
//
// Thresholds:
//   • Bandwidth : > 50 Mbps  → anomaly (yerel test trafiği için makul)
//   • PPS       : > 1,000    → anomaly
//
const BW_THRESHOLD_MBPS = 5;    // Mbps (Daha düşük threshold saldırı testlerini kolaylaştırır)
const PPS_THRESHOLD     = 200;  // paket/sn

setInterval(() => {
    // Gerçek throughput (Mbps = Megabit/sn). Çarpansız, gerçek değer.
    const actualTcpBw = (realTraffic.tcpBytes * 8) / 1_000_000;  // Mbps
    const actualUdpBw = (realTraffic.udpBytes * 8) / 1_000_000;  // Mbps

    const currentTcpPps = realTraffic.tcpPackets;
    const currentUdpPps = realTraffic.udpPackets;

    const isTcpAnomaly = actualTcpBw > BW_THRESHOLD_MBPS || currentTcpPps > PPS_THRESHOLD;
    const isUdpAnomaly = actualUdpBw > BW_THRESHOLD_MBPS || currentUdpPps > PPS_THRESHOLD;

    // Anomaly loglama
    if (isTcpAnomaly) {
        logEvent('ALERT', 'TCP', `Anomaly detected: ${actualTcpBw.toFixed(2)} Mbps | ${currentTcpPps} pps`);
    }
    if (isUdpAnomaly) {
        logEvent('ALERT', 'UDP', `Anomaly detected: ${actualUdpBw.toFixed(2)} Mbps | ${currentUdpPps} pps`);
    }

    // MONGODB'YE GERÇEK ZAMANLI LOG YAZIMI
    if (logsBuffer.length > 0 && logsCollection) {
        const logsToInsert = logsBuffer.map(log => {
            let isAnomaly = false;
            let threatType = '';

            if (log.protocol === 'TCP' && isTcpAnomaly) {
                isAnomaly = true;
                threatType = 'TCP_Flood';
            } else if (log.protocol === 'UDP' && isUdpAnomaly) {
                isAnomaly = true;
                threatType = 'UDP_Flood';
            }

            // Gerçek anlık verileri loga yapıştır (Arayüzde göstermek için)
            log.current_bw = log.protocol === 'TCP' ? actualTcpBw : actualUdpBw;
            log.current_pps = log.protocol === 'TCP' ? currentTcpPps : currentUdpPps;

            if (isAnomaly) {
                // Risk skoru (Güvenilirlik) hesaplama: Threshold'u ne kadar açtığına göre %50 - %99 arası.
                const ppsRatio = log.current_pps / PPS_THRESHOLD;
                const bwRatio = log.current_bw / BW_THRESHOLD_MBPS;
                const worstRatio = Math.max(ppsRatio, bwRatio, 1);
                let dynamicScore = 0.50 + ((worstRatio - 1) * 0.15); // Her katı aşımına %15 ekle
                if (dynamicScore > 0.99) dynamicScore = 0.99;

                log.security_analysis = {
                    is_anomaly: true,
                    threat_type: threatType,
                    confidence_score: parseFloat(dynamicScore.toFixed(2))
                };
            }
            return log;
        });

        // Veritabanına the log array'i topluca yaz. Hata alırsa konsola yaz ve uygulamanın çökmesini engelle.
        logsCollection.insertMany(logsToInsert)
            .then(res => console.log(`💾 MongoDB'ye ${res.insertedCount} anomali paketi kaydedildi!`))
            .catch(err => console.error("MongoDB Insert Error:", err));
        logsBuffer = []; // Buffer'ı sıfırla
    } else {
        logsBuffer = []; // MongoDB bağlı değilse bile bellek sızıntısını önle
    }

    // Top IP tablosu
    const topIPs = Object.entries(liveIPs)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([ip, hits]) => ({
            ip,
            asn: getMockASN(ip),
            flows: hits.toLocaleString(),
            status: 'Passed'
        }));

    statsTcp.bw      = actualTcpBw;   // Mbps
    statsTcp.pps     = currentTcpPps;
    statsTcp.blocked = 0;

    statsUdp.bw      = actualUdpBw;   // Mbps
    statsUdp.pps     = currentUdpPps;
    statsUdp.blocked = 0;

    io.emit('network-stats', {
        tcp:     statsTcp,
        udp:     statsUdp,
        realIPs: topIPs.length > 0 ? topIPs : null,
        blockedIPs: Array.from(blockedIPs)
    });

    // Her saniye sıfırla — anlık ölçüm
    realTraffic.tcpBytes   = 0;
    realTraffic.udpBytes   = 0;
    realTraffic.tcpPackets = 0;
    realTraffic.udpPackets = 0;
    liveIPs = {};
}, 1000);

io.on('connection', (socket) => {
    console.log('📡  Dashboard client bağlandı');
});

server.listen(PORT, () => {
    console.log(`\n🚀  REAL-TIME MONITORING SERVER ÇALIŞIYOR`);
    console.log(`    Dashboard  : http://localhost:${PORT}`);
    console.log(`    TCP Port   : ${TCP_PORT}`);
    console.log(`    UDP Port   : ${UDP_PORT}`);
    console.log(`    Anomaly BW : >${BW_THRESHOLD_MBPS} Mbps`);
    console.log(`    Anomaly PPS: >${PPS_THRESHOLD} pps\n`);
});
