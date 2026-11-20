import bluetooth, io, os, time

ble = bluetooth.BLE()
ble.active(True)

NUS_UUID = bluetooth.UUID('6e400001-b5a3-f393-e0a9-e50e24dcca9e')
RX_UUID  = bluetooth.UUID('6e400002-b5a3-f393-e0a9-e50e24dcca9e')
TX_UUID  = bluetooth.UUID('6e400003-b5a3-f393-e0a9-e50e24dcca9e')

((tx_h, rx_h),) = ble.gatts_register_services((
    (NUS_UUID, (
        (TX_UUID, bluetooth.FLAG_NOTIFY),
        (RX_UUID, bluetooth.FLAG_WRITE | bluetooth.FLAG_WRITE_NO_RESPONSE),
    )),
))
ble.gatts_set_buffer(rx_h, 2048, True)

conn_h = None
rx_buf = bytearray()
pending_code = None

class BleStream(io.IOBase):
    def write(self, data):
        if conn_h is not None:
            mv = memoryview(data)
            for i in range(0, len(mv), 20):
                try:
                    ble.gatts_notify(conn_h, tx_h, mv[i:i+20])
                    time.sleep_ms(5)
                except Exception:
                    pass
        return len(data)
    def readinto(self, buf):
        return None

os.dupterm(BleStream())

def adv():
    name = b'PLAZMA-ESP32'
    ble.gap_advertise(100000, b'\x02\x01\x06' + bytes([len(name) + 1, 0x09]) + name)

def bt_irq(ev, data):
    global conn_h, rx_buf, pending_code
    if ev == 1:
        conn_h = data[0]
    elif ev == 2:
        conn_h = None
        adv()
    elif ev == 3:
        chunk = ble.gatts_read(rx_h)
        if b'\x04' in chunk:
            part = chunk.split(b'\x04', 1)[0]
            try:
                pending_code = (bytes(rx_buf) + part).decode()
            except Exception as e:
                print('BLE_DECODE_ERR:', e)
            rx_buf = bytearray()
        else:
            rx_buf.extend(chunk)

ble.irq(bt_irq)
adv()
print('BLE Wireless Listener Active as PLAZMA-ESP32!')

while True:
    if pending_code is not None:
        code_to_run = pending_code
        pending_code = None
        try:
            exec(code_to_run, globals())
        except Exception as e:
            print('BLE_ERR:', e)
    time.sleep_ms(50)
