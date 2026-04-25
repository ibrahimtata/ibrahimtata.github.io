import socket
import time
import threading
import sys

# ─── YAPILANDIRMA ──────────────────────────────────────────────────────────────
TARGET_IP = "127.0.0.1"
TCP_PORT  = 8080
UDP_PORT  = 8081

# UDP için güvenli paket boyutu (Windows MTU uyumlu, 65535 büyük paket sorun çıkarıyordu)
UDP_PAYLOAD_SIZE = 1400   # byte
TCP_PAYLOAD_SIZE = 65535  # byte

THREADS = 8  # Her saldırı türü için thread sayısı

# ─── TCP FLOOD ─────────────────────────────────────────────────────────────────
def tcp_flood(thread_id):
    payload = b"X" * TCP_PAYLOAD_SIZE
    print(f"  [TCP Thread-{thread_id}] Baslatildi -> {TARGET_IP}:{TCP_PORT}")
    while True:
        try:
            s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            s.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
            s.settimeout(3)
            s.connect((TARGET_IP, TCP_PORT))
            while True:
                s.send(payload)
                time.sleep(0.005)
        except ConnectionRefusedError:
            print(f"  [TCP Thread-{thread_id}] HEDEF BAĞLANTIYI DİREKT REDDETTİ (BLOCKED)!")
            time.sleep(1)
        except ConnectionResetError:
            print(f"  [TCP Thread-{thread_id}] HEDEF BAĞLANTIYI KOPARDI (DROP)!")
            time.sleep(1)
        except Exception as e:
            # Bağlantı kesilirse 1 sn bekle ve tekrar dene
            time.sleep(1)
        finally:
            try:
                s.close()
            except Exception:
                pass

# ─── UDP FLOOD ─────────────────────────────────────────────────────────────────
def udp_flood(thread_id):
    payload = b"X" * UDP_PAYLOAD_SIZE
    print(f"  [UDP Thread-{thread_id}] Baslatildi -> {TARGET_IP}:{UDP_PORT}")
    try:
        client = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        while True:
            try:
                client.sendto(payload, (TARGET_IP, UDP_PORT))
                time.sleep(0.005)
            except ConnectionError:
                print(f"  [UDP Thread-{thread_id}] Gönderim engellendi (OS-LEVEL BLOCK).")
                time.sleep(0.5)
            except Exception as e:
                print(f"  [UDP Thread-{thread_id}] Gönderme hatası: {e}")
                time.sleep(0.5)
    except Exception as e:
        print(f"  [UDP Thread-{thread_id}] Socket hatası: {e}")

# ─── THREAD LAUNCHER ──────────────────────────────────────────────────────────
def launch(mode):
    """mode: 'tcp', 'udp' veya 'multi'"""
    thread_list = []
    modes = []

    if mode in ('tcp', 'multi'):
        modes.append(('TCP', tcp_flood))
    if mode in ('udp', 'multi'):
        modes.append(('UDP', udp_flood))

    for label, target_fn in modes:
        for i in range(THREADS):
            t = threading.Thread(target=target_fn, args=(i + 1,), daemon=True)
            thread_list.append(t)
            t.start()

    print(f"\n  OK  {', '.join(m[0] for m in modes)} flood AKTIF - Dashboard'u kontrol et.")
    print("  Durdurmak için CTRL+C\n")

    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        print("\n  STOP  Saldırı DURDURULDU.")
        sys.exit(0)

# ─── ANA MENÜ ─────────────────────────────────────────────────────────────────
if __name__ == "__main__":
    print("\n" + "=" * 50)
    print("   SOC Dashboard — DDoS Test Aracı")
    print("   Hedef : " + TARGET_IP)
    print("   Mod   : Gerçek Trafik Simülasyonu")
    print("=" * 50)
    print("\n  [1]  TCP Flood   (Port 8080)")
    print("  [2]  UDP Flood   (Port 8081)  - MTU uyumlu")
    print("  [3]  Multi-Vector (TCP + UDP aynı anda)")
    print("")

    choice = input("  Saldırı türü seçin (1/2/3): ").strip()

    if choice == "1":
        launch("tcp")
    elif choice == "2":
        launch("udp")
    elif choice == "3":
        launch("multi")
    else:
        print("  X  Geçersiz seçim!")
        sys.exit(1)
