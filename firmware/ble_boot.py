import bluetooth, time
from micropython import const
ble = bluetooth.BLE()
ble.active(True)
NUS_UUID = bluetooth.UUID('6e400001-b5a3-f393-e0a9-e50e24dcca9e')
RX_UUID  = bluetooth.UUID('6e400002-b5a3-f393-e0a9-e50e24dcca9e')
TX_UUID  = bluetooth.UUID('6e400003-b5a3-f393-e0a9-e50e24dcca9e')
((tx_h, rx_h),) = ble.gatts_register_services(((NUS_UUID, ((TX_UUID, bluetooth.FLAG_NOTIFY), (RX_UUID, bluetooth.FLAG_WRITE | bluetooth.FLAG_WRITE_NO_RESPONSE))),))
ble.gatts_set_buffer(rx_h, 512, True)
rx_buf = b''
def bt_irq(ev, data):
    global rx_buf
    if ev == 3:
        chunk = ble.gatts_read(rx_h)
        if b'\x04' in chunk:
            code = (rx_buf + chunk.replace(b'\x04', b'')).decode()
            rx_buf = b''
            try: exec(code, globals())
            except Exception as e: print('BLE_ERR:', e)
        else: rx_buf += chunk
    elif ev == 2: adv()
ble.irq(bt_irq)
def adv():
    name = b'PLAZMA-ESP32'
    ble.gap_advertise(100000, b'\x02\x01\x06' + bytes([len(name)+1, 0x09]) + name)
adv()
print('BLE Wireless Listener Active as PLAZMA-ESP32!')
