/* 离线范例 · 单电阻采样与三相电流重构
 * 相电流从桥臂流向电机为正，直流电流从母线正端流入逆变器为正。三线制，忽略一周期内电流变化。
 * V1…V6 的上管开关状态依次为 100、110、010、011、001、101。输入为两次实测的矢量编号、有效时长和母线电流。
 * 1.6 μs 是本例给定的最小窗口，含建立和采集时间。任一矢量不可测就丢弃这一对。
 * 仅处理合成记录，不访问硬件。时间列单位为秒。
 */
#include <assert.h>
#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

typedef struct { int vector; double width_us, bus_a; } Reading;
typedef struct { double a, b, c; } Phases;

static bool reconstruct(Reading x, Reading y, double min_us, Phases *out) {
    if (!out || !isfinite(min_us) || min_us <= 0) return false;
    int step = y.vector >= 1 && y.vector <= 6 && x.vector >= 1 && x.vector <= 6
               ? (y.vector - x.vector + 6) % 6 : 0;
    if (step != 1 && step != 5) return false;  // 仅接受相邻矢量，允许反序

    // V1 读到 ia；V2 读到 ia+ib=-ic。后续各扇区按相序轮换。
    const int phase[6] = {0, 2, 1, 0, 2, 1};
    double i[3] = {0};
    int missing = 3;  // 三个下标之和为 3
    Reading sample[2] = {x, y};
    for (int j = 0; j < 2; ++j) {
        Reading s = sample[j];
        if (!isfinite(s.width_us) || s.width_us < min_us || !isfinite(s.bus_a))
            return false;
        int p = phase[s.vector - 1];
        i[p] = s.vector % 2 ? s.bus_a : -s.bus_a;
        missing -= p;
    }
    i[missing] = -(i[0] + i[1] + i[2]);
    if (!isfinite(i[missing])) return false;
    *out = (Phases){i[0], i[1], i[2]};
    return true;
}

static void selftest(void) {
    const double link[] = {2, -1, -3, -2, 1, 3};  // ia=2, ib=-3, ic=1
    Phases p = {0};
    for (int k = 0; k < 6; ++k) {
        int j = (k + 1) % 6;
        Reading x = {k+1, 2, link[k]}, y = {j+1, 1.6, link[j]};
        assert(reconstruct(x, y, 1.6, &p) && p.a == 2 && p.b == -3 && p.c == 1);
        assert(reconstruct(y, x, 1.6, &p) && p.a == 2 && p.b == -3 && p.c == 1);
        assert(!reconstruct(x, x, 1.6, &p));
        y.width_us = 1.59;
        assert(!reconstruct(x, y, 1.6, &p));
        x.vector = 0;
        assert(!reconstruct(x, y, 1, &p));
    }
}

static int trace(void) {
    const double tau = 2 * acos(-1.0);
    puts("time_s,ia_A,ib_A,ic_A,theta_e_rad,bus1_A,bus2_A,v1,v2");
    for (int k = 0; k < 1200; ++k) {
        double theta = tau * (k % 240 + 0.5) / 240;
        double a = -5 * sin(theta), b = -5 * sin(theta - tau/3), c = -a - b;
        // 合成母线读数由导通上管求和生成，窗口已由调制器保证。
        double link[] = {a, a+b, b, b+c, c, a+c};
        int u = k % 240 / 40, v = (u + 1) % 6;
        Reading x = {u + 1, 10, link[u]}, y = {v + 1, 7, link[v]};
        Phases p;
        if (!reconstruct(x, y, 1.6, &p)) return 1;
        printf("%.10f,%.9f,%.9f,%.9f,%.10f,%.9f,%.9f,%d,%d\n",
               k/12000.0, p.a, p.b, p.c, theta, x.bus_a, y.bus_a, x.vector, y.vector);
    }
    return 0;
}

int main(int argc, char **argv) {
    if (argc == 2 && strcmp(argv[1], "--selftest") == 0) {
        selftest();
        puts("PASS single_shunt C99");
        return 0;
    }
    if (argc == 1 || (argc == 2 && strcmp(argv[1], "--csv") == 0))
        return trace();
    fprintf(stderr, "Usage: %s [--selftest|--csv]\n", argv[0]);
    return 2;
}
