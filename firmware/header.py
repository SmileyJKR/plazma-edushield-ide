from machine import Pin, PWM, ADC, SoftI2C, time_pulse_us
import time, dht

# --- V2 PCB Color Port & Pin Mapping ---
PORTS = {{PORTS}}
LED = Pin({{LED_PIN}}, Pin.OUT)
SW1 = Pin({{SW1_PIN}}, Pin.IN, Pin.PULL_UP)
PIR = Pin({{PIR_PIN}}, Pin.IN)
LDR = ADC(Pin({{LDR_PIN}}))
M1 = (Pin({{M1_A}}, Pin.OUT), Pin({{M1_B}}, Pin.OUT))
M2 = (Pin({{M2_A}}, Pin.OUT), Pin({{M2_B}}, Pin.OUT))
I2C_BUS = SoftI2C(sda=Pin(8), scl=Pin(9))
I2C_BUS = SoftI2C(sda=Pin(8), scl=Pin(9))
SONAR_TRIG = Pin(41, Pin.OUT)   
SONAR_ECHO = Pin(40, Pin.IN)    


def set_servo_angle(port_color, deg):
    pwm = PWM(Pin(PORTS[port_color]), freq=50)
    pwm.duty(int(26 + (max(0, min(180, deg)) / 180.0) * 102))

def set_servo_rot(port_color, direction, speed):
    pwm = PWM(Pin(PORTS[port_color]), freq=50)
    pwm.duty(int(77 + direction * (max(0, min(100, speed)) / 100.0) * 50))

def set_dc_motor(m, d):
    p1, p2 = M1 if m == 'M1' else M2
    p1.value(1 if d == 'FWD' else 0); p2.value(1 if d == 'REV' else 0)

def car_drive(action):
    t = {'FWD':('FWD','FWD'),'BWD':('REV','REV'),'LEFT':('REV','FWD'),'RIGHT':('FWD','REV')}
    d1, d2 = t.get(action, ('STOP','STOP'))
    set_dc_motor('M1', d1); set_dc_motor('M2', d2)

def read_distance_mm():
    SONAR_TRIG.value(0)
    time.sleep_us(2)
    SONAR_TRIG.value(1)
    time.sleep_us(10)
    SONAR_TRIG.value(0)
    dur = time_pulse_us(SONAR_ECHO, 1, 30000)
    if dur <= 0:
        return -1
    return int((dur * 0.343) / 2)

def read_sensor(port_color, stype):
    pin_num = PORTS[port_color]
    if stype == 'TEMP':
        try:
            data = I2C_BUS.readfrom_mem(0x48, 0x00, 2)
            raw = (data[0] << 8) | data[1]
            if raw >= 0x8000:
                raw -= 0x10000
            return round((raw >> 7) * 0.5, 1)
        except Exception as e:
            print('TEMP_I2C_ERR:', e)
            return None
    if stype == 'HUMID':
        try:
            d = dht.DHT11(Pin(pin_num))
            d.measure()
            return d.humidity()
        except Exception as e:
            print('HUMID_ERR:', e)
            return None
    if stype == 'DIST':
        return read_distance_mm()
    raw = ADC(Pin(pin_num)).read()
    if stype == 'LIGHT':
        return round((raw / 4095.0) * 100.0, 1)
    return raw

def start_ble_rc(ble_name, servo_port):
    print(f'BLE_READY|{ble_name}|Servo:{servo_port}')

def ai_camera_detect(port, target):
    return False

_log_count = 0
_log_done = False
def log_to_sheets(url, s1, s2, s3, period_sec, max_logs=45):
    global _log_count, _log_done
    if _log_count >= max_logs:
        if not _log_done:
            _log_done = True
            print('SHEETS_DONE|' + str(max_logs))
        time.sleep(1)
        return
    _log_count += 1
    print(f'SHEETS_LOG|{url}|{s1}|{s2}|{s3}|{_log_count}/{max_logs}')
    time.sleep(period_sec)

# --- Student Block Program ---
