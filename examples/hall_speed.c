/* 离线范例 · 霍尔换相序列校验与边沿测速
 * 三路霍尔信号每个电周期给出 6 个等距边沿，正序 001→101→100→110→010→011。
 * 16 位计数器每拍 1 μs。须用独立超时标志排除长时间静止和整圈计数丢失。方向改变后重等一个完整扇区。
 * 按事件输出，时间间隔不等。valid=0 时 rpm_held 保留上次值，仅便于画图，不可送入闭环。
 * 仅处理合成记录，不访问硬件。时间列单位为秒。
 */
#include <assert.h>
#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

typedef struct {
    int last_sector, direction;
    uint16_t last_tick;
    bool ready;
    double held;
} Hall;

typedef struct { int delta_us, direction; double rpm; bool valid; } Speed;

static int sector(int code) {
    const int index[8] = {-1, 0, 4, 5, 2, 1, 3, -1};
    return code >= 0 && code < 8 ? index[code] : -1;
}

static Speed edge(Hall *h, int code, uint16_t tick, int pairs, bool timed_out) {
    Speed r = {0, 0, h->held, false};
    int now = sector(code);
    if (now < 0 || pairs < 1 || pairs > 1000) {
        h->ready = false;
        h->direction = 0;
        return r;
    }
    if (!h->ready || timed_out) {
        *h = (Hall){now, 0, tick, true, h->held};
        return r;
    }
    int delta = (now - h->last_sector + 6) % 6;
    int us = (uint16_t)(tick - h->last_tick);
    h->last_sector = now;
    h->last_tick = tick;
    if (us < 50 || us >= 30000 || (delta != 1 && delta != 5)) {
        h->direction = 0;
        return r;
    }
    int sign = delta == 1 ? 1 : -1;
    r.delta_us = us;
    r.direction = sign;
    if (sign == h->direction) {
        h->held = sign * 60e6 / (6.0 * pairs * us);
        r.rpm = h->held;
        r.valid = true;
    }
    h->direction = sign;
    return r;
}

static void selftest(void) {
    Hall h = {0};
    assert(!edge(&h, 1, 63000, 4, false).valid);
    assert(!edge(&h, 5, 65000, 4, false).valid);
    Speed z = edge(&h, 4, 1464, 4, false);
    assert(z.valid && z.delta_us == 2000 && fabs(z.rpm - 1250) < 1e-8);
    assert(!edge(&h, 5, 1700, 4, false).valid);
    z = edge(&h, 1, 3700, 4, false);
    assert(z.valid && fabs(z.rpm + 1250) < 1e-8);
    assert(!edge(&h, 3, 5700, 4, true).valid);
    assert(!edge(&h, 6, 6700, 4, false).valid);
    assert(!edge(&h, 7, 7000, 4, false).valid && !h.ready);
    assert(!edge(&h, 0, 8000, 4, false).valid);
}

static int trace(void) {
    const int sequence[] = {1, 5, 4, 6, 2, 3};
    Hall h = {0};
    int t = 0, pos = 0;
    puts("time_s,hall,timer_us,delta_us,direction,rpm_held,valid");
    for (int k = 0; k < 384; ++k) {
        int dt = k == 240 ? 70000 : 2500 - 7*(k % 144);
        if (k) {
            t += dt;
            pos = (pos + (k < 192 ? 1 : 5)) % 6;
        }
        int code = k == 90 ? 7 : sequence[pos];
        uint16_t stamp = (uint16_t)(61000 + t);
        Speed r = edge(&h, code, stamp, 4, dt >= 30000);
        printf("%.6f,%d,%u,%d,%d,%.9f,%d\n", t/1e6, code, (unsigned)stamp,
               r.delta_us, r.direction, r.rpm, r.valid ? 1 : 0);
    }
    return 0;
}

int main(int argc, char **argv) {
    if (argc == 2 && strcmp(argv[1], "--selftest") == 0) {
        selftest();
        puts("PASS hall_speed C99");
        return 0;
    }
    if (argc == 1 || (argc == 2 && strcmp(argv[1], "--csv") == 0))
        return trace();
    fprintf(stderr, "Usage: %s [--selftest|--csv]\n", argv[0]);
    return 2;
}
