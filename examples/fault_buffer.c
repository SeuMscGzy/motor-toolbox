/* 离线范例 · 故障首因锁存与触发前后环形录波
 * 在 20 kHz 合成信号中捕捉首个非零故障字，最多保留触发前 384 点、触发点和之后 127 点。触发时刻为 0 s。
 * 故障位 0 和位 1 分别代表示例中的电流事件和母线事件；同拍多位置位时整体保留，不推断先后关系。
 * 单写者顺序调用，冻结后再读。只记录已给定的状态，不执行保护、复位或重新使能。
 * 仅处理合成记录，不访问硬件。时间列单位为秒。
 */
#include <assert.h>
#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

enum { PRE = 384, POST = 127, SIZE = PRE + 1 + POST };

typedef struct { int tick; double iq, dc; unsigned flags; } Frame;
typedef struct {
    Frame ring[SIZE];
    int next, count, trigger, after;
    unsigned first;
    bool frozen;
} Capture;

static bool push(Capture *c, Frame f) {
    if (!c || c->frozen || f.tick < 0 || !isfinite(f.iq) || !isfinite(f.dc))
        return false;
    if (c->count && f.tick <= c->ring[(c->next + SIZE - 1) % SIZE].tick)
        return false;
    c->ring[c->next] = f;
    c->next = (c->next + 1) % SIZE;
    if (c->count < SIZE) ++c->count;
    if (c->first) {
        if (++c->after == POST) c->frozen = true;
    } else if (f.flags) {
        c->first = f.flags;
        c->trigger = f.tick;
    }
    return true;
}

static bool get(const Capture *c, int index, Frame *out) {
    if (!c || !c->frozen || !out || index < 0 || index >= c->count) return false;
    *out = c->ring[(c->next + SIZE - c->count + index) % SIZE];
    return true;
}

static void selftest(void) {
    Capture c = {0};
    Frame f = {0, 1, 48, 3};
    assert(push(&c, f) && !push(&c, f) && !get(&c, 0, &f));
    for (int k = 1; k <= POST; ++k)
        assert(push(&c, (Frame){k, 0, 48, 2}));
    assert(c.frozen && c.first == 3 && c.count == POST+1);
    assert(!push(&c, (Frame){POST+1, 0, 48, 1}));
    assert(get(&c, 0, &f) && f.tick == 0 && f.flags == 3);
    assert(!get(&c, c.count, &f));

    c = (Capture){0};
    assert(!push(&c, (Frame){0, NAN, 48, 0}));
    for (int k = 0; k <= 3*SIZE+POST; ++k)
        assert(push(&c, (Frame){k, 1, 48, k == 3*SIZE ? 1u : 0u}));
    assert(get(&c, 0, &f) && f.tick == 3*SIZE - PRE);
    assert(get(&c, PRE, &f) && f.tick == c.trigger);
    assert(get(&c, SIZE-1, &f) && f.tick == 3*SIZE + POST);
}

static int trace(int early) {
    Capture c = {0};
    int event = early ? 17 : 1460;
    for (int k = 0; !c.frozen && k <= event+POST; ++k) {
        int d = k - event;
        double iq = d < -8 ? 4 + .25*sin(.12*d)
                  : (d < 0 ? 12 + d : 12*exp(-d/18.0));
        double dc = 48 + (d > 0 ? 8*(1 - exp(-d/20.0)) : 0);
        unsigned flags = (d == 0 ? 1u : 0u) | (d >= 20 ? 2u : 0u);
        if (!push(&c, (Frame){k, iq, dc, flags})) return 1;
    }
    if (!c.frozen) return 1;
    puts("time_s,iq_A,udc_V,flags,first_flags,trigger");
    for (int j = 0; j < c.count; ++j) {
        Frame f;
        if (!get(&c, j, &f)) return 1;
        int d = f.tick - c.trigger;
        printf("%.8f,%.9f,%.9f,%u,%u,%d\n", d/20000.0, f.iq, f.dc,
               f.flags, d >= 0 ? c.first : 0u, d == 0 ? 1 : 0);
    }
    return 0;
}

int main(int argc, char **argv) {
    if (argc == 2 && strcmp(argv[1], "--selftest") == 0) {
        selftest();
        puts("PASS fault_buffer C99");
        return 0;
    }
    if (argc == 1 || (argc == 2 && strcmp(argv[1], "--csv") == 0))
        return trace(0);
    if (argc == 2 && strcmp(argv[1], "--early") == 0) return trace(1);
    fprintf(stderr, "Usage: %s [--selftest|--csv|--early]\n", argv[0]);
    return 2;
}
